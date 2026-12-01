export interface MutationAck {
  /** Revision produced by this write (mirror of state.revision). */
  revision?: number;
  /** Client event ids durably committed by this write (includes a duplicate's original). */
  ackedClientEventIds: string[];
  /** Optional client sequence echoed back for ordering diagnostics. */
  clientSeq?: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  message?: string;
  timestamp: string;
  ack?: MutationAck;
}

/** Shape returned by match mutation helpers: fresh state plus the ack envelope. */
export interface MutationResult<T> {
  state: T;
  ack: MutationAck;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    message: string;
    code?: string;
    details?: unknown;
  };
  timestamp: string;
}
