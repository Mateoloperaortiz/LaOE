export interface SubmitState {
  errors: Record<string, string>;
  message: string | null;
  values: Record<string, unknown>;
}

export const initialSubmitState: SubmitState = { errors: {}, message: null, values: {} };
