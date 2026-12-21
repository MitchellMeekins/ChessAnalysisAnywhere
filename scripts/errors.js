export class ExportError extends Error {
  /** @param {string} message @param {{allowUsername?:boolean,gameRecordUrl?:string}} options */
  constructor(message, { gameRecordUrl, allowUsername } = {}) {
    super(message);
    this.gameRecordUrl = gameRecordUrl;
    this.allowUsername = allowUsername;
  }
}

export class ArchivePendingError extends ExportError {
  /** @param {{allowUsername?:boolean,gameRecordUrl?:string}} options */
  constructor(options = {}) {
    super(
      "Chess.com has not confirmed this game as finished. If it just ended, it may take a few minutes to appear in the public archive.",
      options,
    );
  }
}

export class ArchiveRateLimitError extends ExportError {
  constructor() {
    super("Chess.com is limiting requests. Try again later.");
  }
}
