/**
 * Stands in for cloudflared in the tests: prints what the real program (2026.12.2)
 * prints, as `script` tells it. The script is a list of steps, given as JSON:
 * { say } prints a line, { wait } sleeps, { address } prints the banner with that
 * address, { connected } the line of a connection, { end } ends with that code.
 * Without `end` it stays open until it is stopped.
 */
const script = JSON.parse(process.argv[2]);
const line = (text) => process.stderr.write(`2026-12-23T13:44:30Z INF ${text}\n`);

for (const step of script) {
  if (step.wait) await new Promise((resolve) => setTimeout(resolve, step.wait));
  if (step.say) line(step.say);
  if (step.address) for (const text of ['+---+', '|  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |', `|  https://${step.address}  |`, '+---+']) line(text);
  if (step.connected) line('Registered tunnel connection connIndex=0 connection=0b1f event=0 ip=198.41.192.77 location=ist04 protocol=quic');
  if (step.end !== undefined) process.exit(step.end);
}
setInterval(() => {}, 1000);
