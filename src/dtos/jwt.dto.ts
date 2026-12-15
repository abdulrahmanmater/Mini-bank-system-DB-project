//jwt.dto

import { UserRole } from "../constants/status.js";

export interface TokenPayload {
  id: string;
  role: UserRole;
  sid: string;
}

export interface IssuedAccessToken {
  token: string;
  iat: number;
  exp: number;
}
