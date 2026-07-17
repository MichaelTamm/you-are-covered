import {NextRequest, NextResponse} from 'next/server';
import {collection, query, where, getDocs, doc, setDoc, updateDoc, addDoc} from 'firebase/firestore';
import {firestore} from '@/lib/firebase';

interface FileCoverage {
  filePath: string;
  lines: Record<string, number>;
  totalLines: number;
  coveredLinesCount: number;
  uncoveredLinesCount: number;
}

function parseLcov(lcovContent: string): FileCoverage[] {
  const files: FileCoverage[] = [];
  let currentFile: FileCoverage | null = null;

  const lines = lcovContent.split(/\r?\n/);
  for (let line of lines) {
    line = line.trim();
    if (line.startsWith('SF:')) {
      const filePath = line.substring(3);
      currentFile = {
        filePath,
        lines: {},
        totalLines: 0,
        coveredLinesCount: 0,
        uncoveredLinesCount: 0,
      };
    } else if (line.startsWith('DA:') && currentFile) {
      const parts = line.substring(3).split(',');
      const lineNum = parts[0];
      const hits = parseInt(parts[1], 10);
      currentFile.lines[lineNum] = hits;
      if (hits > 0) {
        currentFile.coveredLinesCount++;
      } else {
        currentFile.uncoveredLinesCount++;
      }
      currentFile.totalLines++;
    } else if (line === 'end_of_record' && currentFile) {
      files.push(currentFile);
      currentFile = null;
    }
  }
  return files;
}

export async function POST(request: NextRequest) {
  console.log('[API Upload] Received upload request');

  try {
    // 1. Authenticate using Bearer Token
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.log('[API Upload] Missing or invalid Authorization header');
      return NextResponse.json({error: 'Missing or invalid Authorization header'}, {status: 401});
    }

    const token = authHeader.substring(7).trim();

    // Find repository with this token
    console.log('[API Upload] Looking up repo for token');
    const reposRef = collection(firestore, 'repositories');
    const q = query(reposRef, where('token', '==', token));
    const reposSnap = await getDocs(q);

    if (reposSnap.empty) {
      console.log('[API Upload] No repository found for token');
      return NextResponse.json({error: 'Invalid upload token'}, {status: 401});
    }

    const repoDoc = reposSnap.docs[0];
    const repoData = repoDoc.data();
    const repoId = repoDoc.id; // e.g. "owner_name"
    const repoFullName = `${repoData.owner}/${repoData.name}`;

    console.log(`[API Upload] Found repo: ${repoFullName}`);

    // 2. Extract parameters from query or multipart body
    const searchParams = request.nextUrl.searchParams;
    let commitSha = searchParams.get('commit_sha') || '';
    let baseDir = searchParams.get('baseDir') || 'lib';
    let lcovContent = '';

    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const commitField = formData.get('commit_sha');
      if (commitField) commitSha = commitField.toString();
      
      const baseDirField = formData.get('baseDir');
      if (baseDirField) baseDir = baseDirField.toString();

      const coverageFile = formData.get('coverage');
      if (coverageFile) {
        if (typeof coverageFile === 'string') {
          lcovContent = coverageFile;
        } else if (coverageFile instanceof Blob) {
          lcovContent = await coverageFile.text();
        }
      }
    } else {
      // Fallback: Read raw text body
      lcovContent = await request.text();
    }

    if (!commitSha) {
      console.log('[API Upload] Missing commit_sha parameter');
      return NextResponse.json({error: 'Missing commit_sha'}, {status: 400});
    }

    if (!lcovContent) {
      console.log('[API Upload] Missing coverage file content');
      return NextResponse.json({error: 'Missing coverage content (lcov.info)'}, {status: 400});
    }

    console.log(`[API Upload] Parsing LCOV content (${lcovContent.length} bytes) for commit ${commitSha}`);

    // 3. Parse LCOV files
    const parsedFiles = parseLcov(lcovContent);
    console.log(`[API Upload] Parsed ${parsedFiles.length} files from lcov.info`);

    if (parsedFiles.length === 0) {
      return NextResponse.json({error: 'No valid coverage records found in lcov.info'}, {status: 400});
    }

    // Calculate totals
    let totalLinesSum = 0;
    let coveredLinesSum = 0;

    for (const file of parsedFiles) {
      totalLinesSum += file.totalLines;
      coveredLinesSum += file.coveredLinesCount;
    }

    const coveragePercent = totalLinesSum > 0 ? parseFloat(((coveredLinesSum / totalLinesSum) * 100).toFixed(1)) : 0;
    console.log(`[API Upload] Total Coverage calculated: ${coveragePercent}% (${coveredLinesSum}/${totalLinesSum} lines)`);

    // 4. Save Commit Document
    const commitId = `${repoId}_${commitSha}`;
    const commitDocRef = doc(firestore, 'commits', commitId);

    const commitPayload = {
      id: commitId,
      repoId: repoId,
      commitSha: commitSha,
      coverage: coveragePercent,
      timestamp: new Date().toISOString(),
      uploadedBy: 'CI Pipeline'
    };

    console.log(`[API Upload] Saving commit document: ${commitId}`);
    await setDoc(commitDocRef, commitPayload);

    // 5. Save File Coverage Subcollection (synchronously/sequentially)
    console.log(`[API Upload] Saving individual file coverages to subcollection`);
    for (const file of parsedFiles) {
      // Create a unique clean ID for the file to prevent path slash issues in Firestore document ID
      const safeFileId = file.filePath.replace(/\//g, '__');
      const fileDocRef = doc(firestore, 'commits', commitId, 'files', safeFileId);

      await setDoc(fileDocRef, {
        filePath: file.filePath,
        lines: file.lines,
        totalLines: file.totalLines,
        coveredLinesCount: file.coveredLinesCount,
        uncoveredLinesCount: file.uncoveredLinesCount,
        hitCount: file.coveredLinesCount
      });
    }

    // 6. Update Repository with latest details
    console.log(`[API Upload] Updating repository with latest commit & coverage`);
    const repoDocRef = doc(firestore, 'repositories', repoId);
    await updateDoc(repoDocRef, {
      latestCoverage: coveragePercent,
      latestCommit: commitSha,
      updatedAt: new Date().toISOString()
    });

    console.log('[API Upload] Upload processed successfully!');
    return NextResponse.json({
      success: true,
      repo: repoFullName,
      commit: commitSha,
      coverage: coveragePercent,
      filesCount: parsedFiles.length
    });

  } catch (error: any) {
    console.error('[API Upload] Critical Error:', error);
    return NextResponse.json({error: 'Internal Server Error', details: error.message}, {status: 500});
  }
}
