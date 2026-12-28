/**
 * @@ fluent fncts.Dictionary foldLeft
 */
export function foldLeft<A, B>(self: Dictionary<A>, b: B, f: (b: B, a: A) => B): B {
  return self.foldLeftWithIndex(b, (_, b, a) => f(b, a));
}

/**
 * @@ fluent fncts.Dictionary foldLeftWithIndex
 */
export function foldLeftWithIndex<A, B>(self: Dictionary<A>, b: B, f: (k: string, b: B, a: A) => B): B {
  let out   = b;
  const ks  = self.keys;
  const len = ks.length;
  for (let i = 0; i < len; i++) {
    const k = ks[i]!;
    out     = f(k, out, self.toRecord[k]!);
  }
  return out;
}

/**
 * @@ fluent fncts.Dictionary get
 */
export function get<A>(self: Dictionary<A>, key: string): Maybe<A> {
  return Maybe.fromNullable(self.unsafeGet(key));
}

/**
 * @@ fluent fncts.Dictionary set
 */
export function set<A>(self: Dictionary<A>, key: string, value: A): Dictionary<A> {
  return Dictionary({ ...self.toRecord, [key]: value });
}

/**
 * @@ fluent fncts.Dictionary remove
 */
export function remove<A>(self: Dictionary<A>, key: string): Dictionary<A> {
  const out = { ...self.toRecord };
  delete out[key];
  return Dictionary(out);
}

/**
 * @@ fluent fncts.Dictionary update
 */
export function update<A>(self: Dictionary<A>, key: string, f: (a: Maybe<A>) => Maybe<A>): Dictionary<A> {
  return f(self.get(key)).match(
    () => self.remove(key),
    (a) => self.set(key, a),
  );
}

/**
 * @@ getter fncts.Dictionary keys
 */
export function keys<A>(self: Dictionary<A>): ReadonlyArray<string> {
  return unsafeCoerce(Object.keys(self.toRecord));
}

/**
 * @@ fluent fncts.Dictionary map
 */
export function map<A, B>(self: Dictionary<A>, f: (a: A) => B): Dictionary<B> {
  return self.mapWithIndex((_, a) => f(a));
}

/**
 * @@ fluent fncts.Dictionary mapWithIndex
 */
export function mapWithIndex<A, B>(self: Dictionary<A>, f: (k: string, a: A) => B): Dictionary<B> {
  const out = {} as Record<string, B>;
  const ks  = self.keys;
  const len = ks.length;
  for (let i = 0; i < len; i++) {
    const k = ks[i]!;
    out[k]  = f(k, self.toRecord[k]!);
  }
  return Dictionary.get(out);
}

/**
 * @@ static fncts.DictionaryOps __call
 * @@ macro identity
 */
export function fromRecord<A>(self: Record<string, A>): Dictionary<A> {
  return Dictionary.get(self);
}

/**
 * @@ getter fncts.Dictionary toRecord
 * @@ macro identity
 */
export function toRecord<A>(self: Dictionary<A>): Record<string, A> {
  return Dictionary.reverseGet(self);
}

/**
 * @@ fluent fncts.Dictionary unsafeGet
 */
export function unsafeGet<A>(self: Dictionary<A>, key: string): A | undefined {
  return self.toRecord[key];
}
