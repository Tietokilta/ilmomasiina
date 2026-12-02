import { ErrorCode } from "@tietokilta/ilmomasiina-models";
import CustomError from "./customError";

export class InvalidTimezone extends CustomError {
  constructor(message: string) {
    super(400, ErrorCode.INVALID_TIMEZONE, message);
  }
}

export class InvalidLanguage extends CustomError {
  constructor(message: string) {
    super(400, ErrorCode.INVALID_LANGUAGE, message);
  }
}

/** Thrown when an uploaded image can't be rendered, e.g. due to an unsupported format or SVG features. */
export class InvalidImage extends CustomError {
  constructor(message: string) {
    super(400, ErrorCode.INVALID_IMAGE, message);
  }
}
