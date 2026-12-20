export class ExportError extends Error {
  constructor(message, { gameRecordUrl, allowUsername } = {}) {
    super(message);
    this.gameRecordUrl = gameRecordUrl;
    this.allowUsername = allowUsername;
  }
}
