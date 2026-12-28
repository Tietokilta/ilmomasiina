import { ErrorCode } from "@tietokilta/ilmomasiina-models";
import CustomError from "../util/customError";

export class BadSession extends CustomError {
  constructor(message: string) {
    super(401, ErrorCode.BAD_SESSION, message);
  }
}

export class OidcAccessDenied extends CustomError {
  constructor(message: string) {
    super(403, ErrorCode.OIDC_ACCESS_DENIED, message);
  }
}

export class OidcLoginFailed extends CustomError {
  constructor(message: string, code = ErrorCode.OIDC_LOGIN_FAILED) {
    super(401, code, message);
  }
}
