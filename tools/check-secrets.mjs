// Revisa que lo que se va a subir al repositorio no contenga credenciales.
// Uso: node tools/check-secrets.mjs   (antes de cada commit/push). Sale con código 1 si encuentra algo.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PATTERNS = [
  ['Clave de acceso AWS', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Secreto AWS', /aws_secret_access_key|aws_session_token/i],
  ['Clave privada', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['Token de GitHub', /\b(ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{20,}\b/],
  ['Token genérico', /\b(api[_-]?key|secret|token|password)\s*[:=]\s*['"][A-Za-z0-9/+_\-]{16,}['"]/i],
  ['ID de cliente Cognito con secreto', /client_secret/i],
];
const FORBIDDEN_FILES = [/(^|\/)\.env(\.|$)/, /(^|\/)credentials(\.json)?$/, /\.pem$/, /\.key$/, /(^|\/)\.aws\//, /amplify_outputs/, /aws-exports\.js$/];
const BINARY = /\.(png|webp|jpg|jpeg|glb|ico|docx|pdf)$/i;

// Archivos que irían al repo: seguidos por git + nuevos no ignorados
const files = execSync('git ls-files --cached --others --exclude-standard', { encoding: 'utf8' }).split('\n').filter(Boolean);
const problems = [];
for (const f of files) {
  if (FORBIDDEN_FILES.some((re) => re.test(f))) problems.push(`${f}: archivo que nunca debe subirse`);
  if (BINARY.test(f) || f === 'tools/check-secrets.mjs') continue;
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  for (const [name, re] of PATTERNS) if (re.test(text)) problems.push(`${f}: posible ${name}`);
}
if (problems.length) {
  console.error('✘ Posibles secretos encontrados:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`✔ Sin secretos en ${files.length} archivos.`);
