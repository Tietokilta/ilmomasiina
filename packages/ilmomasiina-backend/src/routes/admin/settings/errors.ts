import { ErrorCode } from "@tietokilta/ilmomasiina-models";
import CustomError from "../../../util/customError";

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
