//jwt.dto

import { UserRole } from "../constants/status.js";

export interface TokenPayload {
  id: string;
  role: UserRole;
}
