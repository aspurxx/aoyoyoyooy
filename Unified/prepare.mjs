import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { state, classic, modern } from './config.mjs';
const join = path.join;
const setup = join(state, 'prepared-v1');
function patch(file, find, replace) {
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes(find)) throw Error('Source mismatch: ' + file);
  fs.writeFileSync(
    file,
    text.replace(find, () => replace),
  );
}
function copy(root, dir, names) {
  for (const name of names)
    fs.cpSync(join(root, name), join(dir, name), {
      recursive: true,
      force: false,
      filter: (p) =>
        !(
          root === modern &&
          /^static[\\/]profiles[\\/][^\\/]+/i.test(path.relative(root, p)) &&
          fs.statSync(p).isDirectory()
        ) &&
        !/(?:^|[\\/])(?:\.env.*|tokens\.json|jwt\.secret|config\.ini|logs|\.git|node_modules|.*\.bak)$/i.test(
          p,
        ),
    });
  if (!fs.existsSync(join(dir, 'node_modules')))
    fs.symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'junction');
}
export function prepare() {
  if (fs.existsSync(setup)) return;
  const c = join(state, 'classic'),
    m = join(state, 'modern');
  for (const p of [classic, modern])
    if (!fs.existsSync(join(p, 'node_modules'))) throw Error('Missing dependencies at ' + p);
  for (const dir of [c, m, join(state, 'db')]) fs.mkdirSync(dir, { recursive: true });
  copy(classic, c, ['src', 'Matchmaker', 'package.json']);
  copy(modern, m, ['src', 'package.json', 'responses', 'static', 'public']);
  fs.mkdirSync(join(state, 'hotfixes'), { recursive: true });
  const classicState = join(state, 'Runtime', 'Server');
  fs.mkdirSync(classicState, { recursive: true });
  const oldSelection = join(classic, 'Server', 'active-build.json');
  const selected =
    process.env.SNOW_CLASSIC_BUILD ||
    (fs.existsSync(oldSelection) ? JSON.parse(fs.readFileSync(oldSelection)).Build : '10.40');
  fs.writeFileSync(join(classicState, 'active-build.json'), JSON.stringify({ Build: selected }));
  patch(join(m, 'src/routes/oauth.ts'), 'type: "access",', 'type: "access", jti: crypto.randomUUID(),');
  patch(
    join(m, 'src/utils/handlers/getVersion.ts'),
    'const release=clientBuild(userAgent);',
    'const release=c.req.header("x-snow-release") || clientBuild(userAgent);',
  );
  const ci = join(c, 'src/index.js');
  patch(ci, '.listen(PORT, () => {', '.listen(Number(PORT), "127.0.0.1", () => {');
  patch(ci, 'process.env.XMPP_PORT="7070";', '');
  patch(
    ci,
    'import("./xmpp/xmpp.js").then(()=>{startSocialRelay();startLegacyXmpp();});',
    'import("./xmpp/xmpp.js");',
  );
  patch(join(c, 'src/Utils/syndicateLan.js'), "app.listen(3552,'0.0.0.0')", "app.listen(0,'127.0.0.1')");
  patch(
    join(c, 'Matchmaker/index.js'),
    'new WebSocket({ port: port })',
    'new WebSocket({ port: port,host:"127.0.0.1" })',
  );
  patch(
    join(m, 'src/index.ts'),
    '  startMatchmakingWebSocket();',
    '  // Unified gateway owns matchmaking.',
  );
  // Separate mutable MCP caches and save paths per release. Keep original templates shared.
  const profile = join(m, 'src/routes/mcp.ts');
  let text = fs.readFileSync(profile, 'utf8');
  text = text.replaceAll(
    'const accountId = c.req.param("accountId");',
    'const accountId = c.req.param("accountId");\n      const scope = c.req.header("x-snow-release") || "default";',
  );
  text = text
    .replaceAll('path.join(profilesDir, accountId)', 'path.join(profilesDir, scope, accountId)')
    .replaceAll('$' + '{accountId}_', '$' + '{scope}:' + '$' + '{accountId}_');
  const stamp =
    'profile.accountId = accountId; if(profileId==="athena" && profile.stats?.attributes) profile.stats.attributes.season_num = Number(scope.split(".")[0]);';
  text = text
    .replaceAll('profile = parseJson(templateData);', 'profile = parseJson(templateData); ' + stamp)
    .replaceAll('profile = parseJson(profileData);', 'profile = parseJson(profileData); ' + stamp);
  fs.writeFileSync(profile, text);
  fs.writeFileSync(join(m, 'serve.ts'), 'import "./src/index.ts";\n');
  if (!fs.existsSync(join(state, 'host.key')))
    fs.writeFileSync(join(state, 'host.key'), randomBytes(32).toString('hex'), { mode: 0o600 });
  fs.writeFileSync(setup, 'Private runtime, no launcher changes.\n');
}
if (process.argv[1] === import.meta.filename) prepare();
