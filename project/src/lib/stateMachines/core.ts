/**
 * Strictly-typed, zero-dependency finite state machine primitives and
 * discriminated-union async state helpers.
 *
 * Safe for both server (API routes, services, tests) and client components.
 */

export interface StateMachineDefinition<S extends string> {
  readonly name: string;
  readonly states: readonly S[];
  readonly transitions: Readonly<Record<S, readonly S[]>>;
  readonly terminalStates: readonly S[];
  readonly normalize?: (raw: string) => S | null;
}

export interface TransitionOptions {
  /** Allow transitioning from a state to itself (e.g. idempotent status sync). Defaults to false. */
  allowSelf?: boolean;
}

export class InvalidTransitionError<S extends string = string> extends Error {
  readonly machine: string;
  readonly from: string;
  readonly to: string;
  readonly allowed: readonly S[];
  readonly statusCode: number;

  constructor(machine: string, from: string, to: string, allowed: readonly S[], statusCode = 409) {
    const allowedText = allowed.length > 0 ? allowed.join(", ") : "none (terminal state)";
    super(`Invalid ${machine} transition: "${from}" -> "${to}". Allowed: ${allowedText}.`);
    this.name = "InvalidTransitionError";
    this.machine = machine;
    this.from = from;
    this.to = to;
    this.allowed = allowed;
    this.statusCode = statusCode;
  }
}

export function defineStateMachine<S extends string>(
  def: Omit<StateMachineDefinition<S>, "terminalStates">
): StateMachineDefinition<S> {
  const terminalStates = def.states.filter((s) => def.transitions[s].length === 0);
  return Object.freeze({
    ...def,
    states: Object.freeze([...def.states]),
    terminalStates: Object.freeze(terminalStates),
  });
}

function resolveState<S extends string>(
  machine: StateMachineDefinition<S>,
  value: string
): S | null {
  if ((machine.states as readonly string[]).includes(value)) {
    return value as S;
  }
  return machine.normalize ? machine.normalize(value) : null;
}

export function isValidState<S extends string>(
  machine: StateMachineDefinition<S>,
  value: unknown
): value is S {
  return typeof value === "string" && (machine.states as readonly string[]).includes(value);
}

export function isTerminalState<S extends string>(
  machine: StateMachineDefinition<S>,
  state: string
): boolean {
  const resolved = resolveState(machine, state);
  return resolved !== null && machine.transitions[resolved].length === 0;
}

export function getAllowedTransitions<S extends string>(
  machine: StateMachineDefinition<S>,
  from: string
): readonly S[] {
  const resolved = resolveState(machine, from);
  if (resolved === null) return [];
  return machine.transitions[resolved];
}

export function canTransition<S extends string>(
  machine: StateMachineDefinition<S>,
  from: string,
  to: string,
  options?: TransitionOptions
): boolean {
  const resolvedFrom = resolveState(machine, from);
  const resolvedTo = resolveState(machine, to);
  if (resolvedFrom === null || resolvedTo === null) return false;
  if (resolvedFrom === resolvedTo) return Boolean(options?.allowSelf);
  return machine.transitions[resolvedFrom].includes(resolvedTo);
}

export function assertTransition<S extends string>(
  machine: StateMachineDefinition<S>,
  from: string,
  to: string,
  options?: TransitionOptions
): S {
  const resolvedFrom = resolveState(machine, from);
  const resolvedTo = resolveState(machine, to);
  const allowed = resolvedFrom !== null ? machine.transitions[resolvedFrom] : [];
  if (
    resolvedFrom === null ||
    resolvedTo === null ||
    (resolvedFrom === resolvedTo ? !options?.allowSelf : !allowed.includes(resolvedTo))
  ) {
    throw new InvalidTransitionError<S>(machine.name, String(from), String(to), allowed);
  }
  return resolvedTo;
}

// ─── Discriminated-Union Async State Helpers ─────────────────────────────────

export type AsyncState<T, E = string> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; data: T }
  | { status: "error"; error: E };

export const asyncIdle = <T, E = string>(): AsyncState<T, E> => ({ status: "idle" });
export const asyncLoading = <T, E = string>(): AsyncState<T, E> => ({ status: "loading" });
export const asyncSuccess = <T, E = string>(data: T): AsyncState<T, E> => ({ status: "success", data });
export const asyncError = <T, E = string>(error: E): AsyncState<T, E> => ({ status: "error", error });

export const isAsyncIdle = <T, E>(s: AsyncState<T, E>): s is { status: "idle" } => s.status === "idle";
export const isAsyncLoading = <T, E>(s: AsyncState<T, E>): s is { status: "loading" } => s.status === "loading";
export const isAsyncSuccess = <T, E>(s: AsyncState<T, E>): s is { status: "success"; data: T } => s.status === "success";
export const isAsyncError = <T, E>(s: AsyncState<T, E>): s is { status: "error"; error: E } => s.status === "error";
