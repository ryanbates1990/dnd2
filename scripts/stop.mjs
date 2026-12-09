// Stops whatever is listening on the dev ports (API server and Vite), e.g. a server left
// behind by a closed terminal. Usage: `npm run stop`.
import { execFileSync } from 'node:child_process';

const ports = [Number(process.env.PORT ?? 3001), 5173];

/** PIDs listening on a TCP port. */
function listeners(port) {
  if (process.platform === 'win32') {
    const out = execFileSync('netstat', ['-ano', '-p', 'tcp'], { encoding: 'utf8' });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      // Proto, Local, Foreign, State, PID
      if (cols[3] === 'LISTENING' && cols[1]?.endsWith(`:${port}`)) pids.add(Number(cols[4]));
    }
    return [...pids];
  }
  try {
    const out = execFileSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    return out.split('\n').filter(Boolean).map(Number);
  } catch {
    return []; // lsof exits non-zero when nothing matches
  }
}

function kill(pid) {
  if (process.platform === 'win32') {
    // /T also stops the child processes `tsx watch` and `vite` spawn.
    execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    process.kill(pid, 'SIGTERM');
  }
}

let stopped = 0;
for (const port of ports) {
  for (const pid of listeners(port)) {
    if (!pid) continue;
    try {
      kill(pid);
      console.log(`Stopped PID ${pid} on port ${port}`);
      stopped++;
    } catch (e) {
      console.error(`Could not stop PID ${pid} on port ${port}: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
if (stopped === 0 && !process.exitCode) console.log(`Nothing listening on ${ports.join(' or ')}.`);
