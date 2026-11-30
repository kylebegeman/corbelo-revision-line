/** Thrown when a history, an option or a row index cannot be used. `code` says which rule was broken. */
export class RevisionLineError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "RevisionLineError";
        this.code = code;
    }
}
