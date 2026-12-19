// The processor time a piece of work takes, so a busy machine does not fail a speed test as wall time does.
// Best of three when over `limit`: compiling and garbage collection of other tests count in the same process.
export function cpuMs(f, limit = 0) {
  let best = Infinity;
  for (let i = 0; i < 3 && best >= limit; i++) {
    const t = process.cpuUsage();
    f();
    const { user, system } = process.cpuUsage(t);
    best = Math.min(best, (user + system) / 1000);
  }
  return best;
}
