import { prepare } from './prepare.mjs';
import { boot, shutdown } from './workers.mjs';
import { gateway } from './gateway.mjs';
import { port, address, publicUrl, state } from './config.mjs';
let service, ending;
function stop() {
  if (!ending) {
    service?.close();
    ending = shutdown();
  }
  return ending;
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
try {
  prepare();
  await boot();
  service = gateway();
  await new Promise((resolve, reject) =>
    service.server.once('error', reject).listen(port, address, resolve),
  );
  console.log('Snow unified backend listening at ' + publicUrl + ' · state: ' + state);
  if (process.env.SNOW_MANAGED === '1') {
    process.stdin.on('data', (chunk) => {
      if (chunk.toString().trim() === 'stop') {
        process.stdin.pause();
        stop();
      }
    });
    process.stdin.on('end', stop);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
  await stop();
}
