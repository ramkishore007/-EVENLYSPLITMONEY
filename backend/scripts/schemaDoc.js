// Prints the Markdown schema tables in docs/DATABASE.md from the live Mongoose models: npm run docs:schema
const path = require('path');
process.chdir(path.join(__dirname, ".."));
const mongoose = require(path.resolve('node_modules/mongoose'));
require(path.resolve('models'));
const out = [];
const typeName = (p) => {
  if (p.instance === 'Array') { const c = p.caster || (p.schema && { instance: 'Subdocument' }); return `[${c ? (c.instance === 'ObjectId' && c.options && c.options.ref ? `ObjectId→${c.options.ref}` : c.instance) : 'Mixed'}]`; }
  if (p.instance === 'ObjectId' && p.options.ref) return `ObjectId → ${p.options.ref}`;
  return p.instance;
};
for (const name of Object.keys(mongoose.models).sort()) {
  const m = mongoose.models[name];
  out.push(`### ${name}  \`${m.collection.collectionName}\`\n`);
  out.push('| Field | Type | Rules |', '|---|---|---|');
  m.schema.eachPath((k, p) => {
    if (k === '__v') return;
    const o = p.options || {}; const r = [];
    if (o.required) r.push('required');
    if (o.unique) r.push('unique');
    if (o.enum) r.push('one of: ' + (Array.isArray(o.enum) ? o.enum : o.enum.values).join(', '));
    else if (p.enumValues && p.enumValues.length) r.push('one of: ' + p.enumValues.join(', '));
    if (o.default !== undefined && typeof o.default !== 'function') r.push('default ' + JSON.stringify(o.default));
    if (o.min !== undefined) r.push('min ' + o.min);
    if (o.max !== undefined) r.push('max ' + o.max);
    if (o.maxlength) r.push('max length ' + o.maxlength);
    if (o.select === false) r.push('hidden by default');
    out.push(`| \`${k}\` | ${typeName(p)} | ${r.join('; ')} |`);
  });
  const idx = m.schema.indexes();
  if (idx.length) { out.push('', 'Indexes:'); for (const [f, o] of idx) out.push(`- \`${JSON.stringify(f)}\`${o.unique ? ' unique' : ''}${o.partialFilterExpression ? ' (partial)' : ''}${o.expireAfterSeconds !== undefined ? ` TTL ${o.expireAfterSeconds}s` : ''}`); }
  out.push('');
}
console.log(out.join('\n'));
