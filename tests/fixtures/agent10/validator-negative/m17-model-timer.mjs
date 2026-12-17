// Agent 10 functional interface component. Validator negative fixture: an interface model that retries on a timer.
export const retry = (f) => setTimeout(f, 1000);
