const {
  TOKEN_MAP,
  isWaitToken,
  tokenizeMacro,
  waitTokenMs
} = require('./macros');

class MacroRunner {
  constructor({
    getMacro,
    onWrite,
    onOpenMenu,
    onError,
    sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms)),
    typingSpeed = 60,
    maxDepth = 5
  }) {
    this.getMacro = getMacro;
    this.onWrite = onWrite;
    this.onOpenMenu = onOpenMenu;
    this.onError = onError || (() => {});
    this.sleep = sleep;
    this.typingSpeed = typingSpeed;
    this.maxDepth = maxDepth;
    this.depth = 0;
    this.isExecuting = false;
    this.currentTypingSpeed = 0;
  }

  shouldSuppressInput() {
    return this.isExecuting && this.currentTypingSpeed > 0;
  }

  async run(id) {
    if (this.depth > this.maxDepth) return;
    try {
      const sequence = this.getMacro(id);
      if (!sequence) return;
      this.depth++;
      await this.execute(sequence);
      this.depth--;
    } catch (e) {
      if (this.depth > 0) this.depth--;
      this.onError(e, id);
    }
  }

  async execute(sequence) {
    const wasExecuting = this.isExecuting;
    this.isExecuting = true;
    const parts = tokenizeMacro(sequence);

    for (const part of parts) {
      const token = part.value;
      if (!token) continue;

      if (part.type === 'token' && TOKEN_MAP[token]) {
        await this.executeMappedToken(token);
      } else if (part.type === 'token' && token === '<typing-start>') {
        this.currentTypingSpeed = this.typingSpeed;
      } else if (part.type === 'token' && token === '<typing-end>') {
        this.currentTypingSpeed = 0;
      } else if (part.type === 'token' && isWaitToken(token)) {
        await this.sleep(waitTokenMs(token));
      } else {
        await this.writeText(token);
      }
    }

    this.isExecuting = wasExecuting;
  }

  async executeMappedToken(token) {
    if (token === '<alt-1>' || token === '<opt-1>') {
      this.onOpenMenu();
      return;
    }

    if (token.startsWith('<alt-') || token.startsWith('<opt-')) {
      const id = parseInt(token.match(/\d+/)[0], 10);
      if (id !== 1) await this.run(id);
      return;
    }

    this.onWrite(TOKEN_MAP[token]);
  }

  async writeText(text) {
    if (this.currentTypingSpeed > 0) {
      for (const char of text) {
        this.onWrite(char);
        await this.sleep(this.currentTypingSpeed);
      }
    } else {
      this.onWrite(text);
    }
  }
}

module.exports = MacroRunner;
