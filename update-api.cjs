const fs = require('fs');
const path = require('path');
const apiDir = 'e:/Code2/Androiid/Luids/src/api';
const files = fs.readdirSync(apiDir).filter(f => f.endsWith('.ts'));

for (const file of files) {
  const filePath = path.join(apiDir, file);
  let content = fs.readFileSync(filePath, 'utf8');
  
  const original = content;
  content = content.replace(/axios\.create\(\{\s*baseURL:\s*'\/api'\s*\}\)/g, "axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })");
  
  if (content !== original) {
    fs.writeFileSync(filePath, content);
    console.log('Updated ' + file);
  }
}
