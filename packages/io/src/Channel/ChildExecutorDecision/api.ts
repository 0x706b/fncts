import type { ChildExecutorDecision } from "@fncts/io/Channel/ChildExecutorDecision/definition";

/**
 * @@ fluent fncts.io.Channel.ChildExecutorDecision match
 */
export function match<A, B, C>(
  self: ChildExecutorDecision,
  onContinue: () => A,
  onClose: (value: any) => B,
  onYield: () => C,
): A | B | C {
  switch (self._tag) {
    case "Continue": {
      return onContinue();
    }
    case "Close": {
      return onClose(self.value);
    }
    case "Yield": {
      return onYield();
    }
  }
}
