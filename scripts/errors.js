export class ExportError extends Error {
  /** @param {string} message @param {{allowUsername?:boolean,gameRecordUrl?:string}} options */
  constructor(message, { gameRecordUrl, allowUsername } = {}) {
    super(message);
    this.gameRecordUrl = gameRecordUrl;
    this.allowUsername = allowUsername;
  }
}
