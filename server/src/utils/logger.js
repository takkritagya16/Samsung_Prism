// ============================================================
// Simple structured logger — no external deps needed
// ============================================================
const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const CURRENT_LEVEL = LOG_LEVELS[process.env.LOG_LEVEL || 'debug'];

function format(level, ctx, msg, data) {
  const ts = new Date().toISOString();
  const tag = ctx ? ` [${ctx}]` : '';
  const extra = data !== undefined ? ` ${JSON.stringify(data)}` : '';
  return `[${ts}] [${level.toUpperCase()}]${tag} ${msg}${extra}`;
}

module.exports = {
  info:  (ctx, msg, data) => CURRENT_LEVEL >= LOG_LEVELS.info  && console.log(format('info', ctx, msg, data)),
  warn:  (ctx, msg, data) => CURRENT_LEVEL >= LOG_LEVELS.warn  && console.warn(format('warn', ctx, msg, data)),
  error: (ctx, msg, data) => CURRENT_LEVEL >= LOG_LEVELS.error && console.error(format('error', ctx, msg, data)),
  debug: (ctx, msg, data) => CURRENT_LEVEL >= LOG_LEVELS.debug && console.log(format('debug', ctx, msg, data)),
};
