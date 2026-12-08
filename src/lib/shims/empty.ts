// Empty stand-in for Node built-ins (fs, net) that GramJS only uses in its
// Node code paths. In the browser it talks to Telegram over WebSockets.
const empty = {};
export default empty;
