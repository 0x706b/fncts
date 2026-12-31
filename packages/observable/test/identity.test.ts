import { asyncScheduler } from "@fncts/observable/AsyncScheduler";
import { EnvironmentWith, isObservable, Observable, ObservableTypeId } from "@fncts/observable/Observable/definition";
import { isScheduler, SchedulerTypeId } from "@fncts/observable/Scheduler";
import { isSubscriber, Subscriber, SubscriberTypeId } from "@fncts/observable/Subscriber";
import { isSubscription, Subscription, SubscriptionTypeId } from "@fncts/observable/Subscription";
import { describe, expect, it } from "vitest";

function checkNegative(guard: (u: unknown) => boolean, typeId: symbol, sample: object) {
  const shadowed = Object.create(Object.getPrototypeOf(sample));
  Object.assign(shadowed, sample);
  Object.defineProperty(shadowed, typeId, { value: typeId, configurable: true });
  const wrongInherited = Object.create({ [typeId]: Symbol.for("wrong") });

  expect(guard({ ...sample })).toBe(false);
  expect(guard({ [typeId]: typeId })).toBe(false);
  expect(guard(shadowed)).toBe(false);
  if (typeId !== ObservableTypeId) {
    expect(guard(Object.create({ [typeId]: typeId }))).toBe(true);
  }
  expect(guard(wrongInherited)).toBe(false);
  expect(guard({})).toBe(false);
  expect(guard(null)).toBe(false);
  expect(guard(undefined)).toBe(false);
  expect(guard(0)).toBe(false);
  expect(guard("str")).toBe(false);
  expect(guard(true)).toBe(false);
  expect(guard(Symbol())).toBe(false);
}

describe("observable identity guards", () => {
  it("isSubscription accepts Subscription and Subscriber and rejects invalid inputs", () => {
    const sub        = new Subscription();
    const subscriber = new Subscriber();
    expect(isSubscription(sub)).toBe(true);
    expect(isSubscription(subscriber)).toBe(true);
    checkNegative(isSubscription, SubscriptionTypeId, sub);
  });

  it("isSubscriber accepts Subscriber, retains Subscription identity, and rejects invalid inputs", () => {
    const subscriber = new Subscriber();
    expect(isSubscriber(subscriber)).toBe(true);
    expect(isSubscription(subscriber)).toBe(true);
    checkNegative(isSubscriber, SubscriberTypeId, subscriber);
    expect(isSubscription({ ...subscriber })).toBe(false);
  });

  it("isScheduler accepts asyncScheduler and rejects invalid inputs", () => {
    expect(isScheduler(asyncScheduler)).toBe(true);
    checkNegative(isScheduler, SchedulerTypeId, asyncScheduler);
  });

  it("isObservable accepts Observable and subclasses, requires callable methods, and rejects invalid inputs", () => {
    const obs     = new Observable();
    const envWith = new EnvironmentWith(() => obs);

    expect(isObservable(obs)).toBe(true);
    expect(isObservable(envWith)).toBe(true);
    checkNegative(isObservable, ObservableTypeId, obs);

    const missingSubscribe = new Observable();
    Object.defineProperty(missingSubscribe, "subscribe", { value: undefined, configurable: true });
    expect(isObservable(missingSubscribe)).toBe(false);

    const missingProvideEnv = new Observable();
    Object.defineProperty(missingProvideEnv, "provideEnvironment", { value: "not-a-fn", configurable: true });
    expect(isObservable(missingProvideEnv)).toBe(false);
  });
});
