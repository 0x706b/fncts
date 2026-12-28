/**
 * @@ fluent fncts.io.IO provideSomeLayer
 */
export function provideSomeLayer<R, E, A, RIn, E1, ROut>(
  self: IO<R, E, A>,
  layer: Layer<RIn, E1, ROut>,
  __tsplusTrace?: string,
): IO<RIn | Exclude<R, ROut>, E | E1, A> {
  return self.provideLayer(
    Layer.environment<Exclude<R, ROut>>().and(layer) as Layer<RIn | Exclude<R, ROut>, E1, R>,
    __tsplusTrace,
  );
}

/**
 * @@ static fncts.io.IOAspects provideSomeLayer
 */
export function provideSomeLayerStatic<RIn, E1, ROut>(layer: Layer<RIn, E1, ROut>, __tsplusTrace?: string) {
  return <R, E, A>(self: IO<R, E, A>): IO<RIn | Exclude<R, ROut>, E | E1, A> => {
    return provideSomeLayer(self, layer, __tsplusTrace);
  };
}
