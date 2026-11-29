/**
 * Yield a timer tick after every test (AW-310). Career-length tests run synchronously for many seconds, and Vitest
 * doesn't let the event loop turn between synchronous tests, so its worker's progress reports pile up unanswered
 * behind them. On slow CI runners a minute of that trips "Timeout calling onTaskUpdate" and fails the build.
 */
import { afterEach } from "vitest";

afterEach(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
