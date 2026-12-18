import { initializeApp, applicationDefault, cert, type App } from 'firebase-admin/app';
import { getFirestore, type CollectionReference, type Firestore } from 'firebase-admin/firestore';
import fs from 'node:fs';

interface Args {
  source: string;
  target: string;
  execute: boolean;
  sourceKey?: string;
  targetKey?: string;
}

function parseArgs(argv: string[]): Args {
  let source = '';
  let target = '';
  let execute = false;
  let sourceKey: string | undefined;
  let targetKey: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--source' && argv[i + 1]) source = argv[++i]!;
    else if (arg === '--target' && argv[i + 1]) target = argv[++i]!;
    else if (arg === '--source-key' && argv[i + 1]) sourceKey = argv[++i]!;
    else if (arg === '--target-key' && argv[i + 1]) targetKey = argv[++i]!;
    else if (arg === '--execute') execute = true;
    else if (arg === '--dry-run') execute = false;
  }
  return { source, target, execute, sourceKey, targetKey };
}

function initProjectApp(name: string, projectId: string, keyPath?: string): App {
  const credential = keyPath
    ? cert(JSON.parse(fs.readFileSync(keyPath, 'utf8')))
    : applicationDefault();
  return initializeApp({ credential, projectId }, name);
}

async function copyCollectionRecursive(
  srcCol: CollectionReference,
  dstDb: Firestore | null,
  execute: boolean,
  counts: Map<string, number>,
  pathPrefix = ''
): Promise<void> {
  const colPath = pathPrefix ? `${pathPrefix}/${srcCol.id}` : srcCol.id;
  const snap = await srcCol.get();
  counts.set(colPath, (counts.get(colPath) ?? 0) + snap.size);

  if (execute && dstDb && snap.size > 0) {
    let batch = dstDb.batch();
    let ops = 0;
    for (const doc of snap.docs) {
      batch.set(dstDb.doc(doc.ref.path), doc.data());
      ops += 1;
      if (ops >= 400) {
        await batch.commit();
        batch = dstDb.batch();
        ops = 0;
      }
    }
    if (ops > 0) await batch.commit();
  }

  for (const doc of snap.docs) {
    const subcols = await doc.ref.listCollections();
    for (const sub of subcols) {
      await copyCollectionRecursive(sub, dstDb, execute, counts, `${colPath}/*`);
    }
  }
}

async function countAllCollections(db: Firestore): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const topCols = await db.listCollections();
  for (const col of topCols) {
    await copyCollectionRecursive(col, null, false, counts);
  }
  return counts;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (!args.source) {
    console.error('Error: --source <projectId> is required');
    process.exit(1);
  }
  if (args.execute && !args.target) {
    console.error('Error: --target <projectId> is required with --execute');
    process.exit(1);
  }
  if (args.target && args.target === args.source) {
    console.error('Error: --target must be different from --source');
    process.exit(1);
  }

  const srcApp = initProjectApp('migrate-source', args.source, args.sourceKey);
  const srcDb = getFirestore(srcApp);
  const dstApp = args.target ? initProjectApp('migrate-target', args.target, args.targetKey) : null;
  const dstDb = dstApp ? getFirestore(dstApp) : null;

  console.log(`Mode: ${args.execute ? 'EXECUTE' : 'DRY-RUN'}`);
  console.log(`Source project: ${args.source}`);
  if (args.target) console.log(`Target project: ${args.target}`);

  const srcCounts = new Map<string, number>();
  const topCols = await srcDb.listCollections();
  for (const col of topCols) {
    await copyCollectionRecursive(col, dstDb, args.execute, srcCounts);
  }

  console.log('\nSource collection counts:');
  let srcTotal = 0;
  for (const [col, count] of [...srcCounts.entries()].sort()) {
    console.log(`  ${col}: ${count}`);
    srcTotal += count;
  }
  console.log(`Total source documents: ${srcTotal}`);

  if (args.execute && dstDb) {
    const dstCounts = await countAllCollections(dstDb);
    console.log('\nTarget verification counts:');
    let dstTotal = 0;
    let mismatches = 0;
    for (const [col, expected] of [...srcCounts.entries()].sort()) {
      const actual = dstCounts.get(col) ?? 0;
      dstTotal += actual;
      const ok = actual >= expected;
      if (!ok) mismatches += 1;
      console.log(`  ${col}: ${actual} (expected >= ${expected}) ${ok ? 'OK' : 'MISMATCH'}`);
    }
    console.log(`Total target documents: ${dstTotal}`);
    if (mismatches > 0) {
      console.error(`Migration verification failed with ${mismatches} mismatched collections.`);
      process.exit(1);
    }
    console.log('Migration verified cleanly.');
  }
}

main().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
