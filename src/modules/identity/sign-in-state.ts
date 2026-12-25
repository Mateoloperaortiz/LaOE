import { safeNextPath } from "./domain/pure";

// Aparte de las acciones: en un archivo "use server" cada función exportada queda como server action.

export interface LoginState {
  email: string;
  next: string;
  error: string | null;
  fieldError: string | null;
}

export function initialLoginState(next: string): LoginState {
  return { email: "", next: safeNextPath(next), error: null, fieldError: null };
}

export interface CodeLoginState {
  step: "email" | "code";
  email: string;
  next: string;
  message: string | null;
  error: string | null;
  fieldError: string | null;
}

export function initialCodeLoginState(next: string): CodeLoginState {
  return {
    step: "email",
    email: "",
    next: safeNextPath(next),
    message: null,
    error: null,
    fieldError: null,
  };
}

export interface StepUpState {
  /** La contraseña es el camino principal; el código queda para cuando el correo llegue. */
  mode: "password" | "code";
  next: string;
  error: string | null;
}

export function initialStepUpState(next: string): StepUpState {
  return { mode: "password", next: safeNextPath(next, "/admin"), error: null };
}
