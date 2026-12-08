import fs from 'node:fs'
import YAML from 'yaml'

const jsonPath = 'openapi/openapi.json'
const yamlPath = 'openapi/openapi.yaml'

const j = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
for (const p of Object.keys(j.paths)) delete j.paths[p].options
fs.writeFileSync(jsonPath, JSON.stringify(j, null, 2))

if (fs.existsSync(yamlPath)) {
  const y = YAML.parse(fs.readFileSync(yamlPath, 'utf8'))
  for (const p of Object.keys(y.paths)) delete y.paths[p].options
  fs.writeFileSync(yamlPath, YAML.stringify(y))
}
console.log('OPTIONS removed')