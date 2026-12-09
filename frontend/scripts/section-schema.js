#!/usr/bin/env node
/*
 * The JSON Schema of the page sections is generated from src/sections/schema.ts (the only source) into the backend
 * module, which validates every written page against it. The file is committed because the backend image is built
 * from its own directory and cannot read the frontend sources.
 *
 *   yarn schema:generate   writes the file
 *   yarn schema:check      fails when the committed file differs from what the source generates (the Frontend CI job)
 */
const fs = require('fs');
const path = require('path');
const { createGenerator } = require('ts-json-schema-generator');

const SOURCE = path.resolve(__dirname, '../src/sections/schema.ts');
const TARGET = path.resolve(__dirname, '../../backend/creative-space-backend/src/main/resources/sections/section-schema.json');

function generate() {
  const schema = createGenerator({
    path: SOURCE,
    tsconfig: path.resolve(__dirname, '../tsconfig.json'),
    type: 'Section',
    expose: 'none',
    topRef: false,
    jsDoc: 'extended',
    extraTags: ['x-translatable'],
  }).createSchema('Section');
  return `${JSON.stringify(schema, null, 2)}\n`;
}

const generated = generate();

if (process.argv.includes('--check')) {
  // A Windows checkout may have turned the committed file's line ends into CRLF; the content is what counts.
  const committed = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8').replace(/\r\n/g, '\n') : '';
  if (committed !== generated) {
    const a = committed.split('\n');
    const b = generated.split('\n');
    const line = a.findIndex((text, i) => text !== b[i]);
    const at = line === -1 ? Math.min(a.length, b.length) : line;
    console.error(
      `section-schema.json is out of date: it differs from what src/sections/schema.ts generates (first at line ${at + 1}).\n` +
        `  committed: ${a[at] ?? '(end of file)'}\n  generated: ${b[at] ?? '(end of file)'}\n` +
        'Run "yarn schema:generate" in frontend/ and commit the result. Never edit the JSON by hand.'
    );
    process.exit(1);
  }
  console.log('section-schema.json is up to date.');
} else {
  fs.mkdirSync(path.dirname(TARGET), { recursive: true });
  fs.writeFileSync(TARGET, generated);
  console.log(`Wrote ${path.relative(process.cwd(), TARGET)}`);
}
