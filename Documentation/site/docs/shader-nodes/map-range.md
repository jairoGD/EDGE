# Map Range Shader Node

`Map Range` converts a number from one scale into another. It does not create motion by itself. It interprets an input value and produces a more useful output value for another node.

## The Core Idea

Suppose an object's speed varies from `0` to `1`, but the desired water-ripple emission rate varies from `1` to `8` ripples per second. `Map Range` establishes this relationship:

```text
Input speed:       0 ─────────────── 1
                   │                 │
                   ▼                 ▼
Output frequency:  1 ─────────────── 8
```

With `Linear` mode, EDGE first calculates a normalized position inside the source range:

```text
t = (Value - From Min) / (From Max - From Min)
```

It then applies that same position to the destination range:

```text
Result = To Min + (To Max - To Min) × t
```

For the example above:

| Object speed | Normalized `t` | Resulting emission frequency |
| ---: | ---: | ---: |
| `0.00` | `0.00` | `1.00` ripple/s |
| `0.25` | `0.25` | `2.75` ripples/s |
| `0.50` | `0.50` | `4.50` ripples/s |
| `0.75` | `0.75` | `6.25` ripples/s |
| `1.00` | `1.00` | `8.00` ripples/s |

## Inputs and Controls

| Field | Meaning | Question to ask when configuring it |
| --- | --- | --- |
| `Value` | The number being converted | What value is changing at runtime? |
| `From Min` | Beginning of the expected input range | What should count as the lowest meaningful input? |
| `From Max` | End of the expected input range | At what input should the effect reach its maximum? |
| `To Min` | Output produced at `From Min` | What should happen at rest or at the minimum? |
| `To Max` | Output produced at `From Max` | What is the strongest desired result? |
| `Clamp` | Prevents the normalized value from leaving `0–1` | Should values outside the expected input range be limited? |
| `Mode` | Shapes the transition between the endpoints | Should the response be constant, soft, or immediate? |

If any of these sockets is connected, the connected value overrides the number displayed in that field.

## Clamp

With `Clamp` enabled:

- Inputs below `From Min` produce `To Min`.
- Inputs above `From Max` produce `To Max`.
- The result cannot overshoot the configured destination range.

For movement-driven effects, keeping `Clamp` enabled is normally the safest choice. Without it, an unexpectedly fast object can produce a much larger value than `To Max`.

## Modes

### Linear

`Linear` changes at a constant rate. Halfway through the input range produces a result halfway through the output range. It is predictable and is the recommended starting point for emission frequency.

### Smooth Step

`Smooth Step` eases into and out of the range. Small changes near the minimum and maximum produce gentler changes in the result.

Use it when the transition out of rest feels abrupt.

### Smoother Step

`Smoother Step` applies a stronger ease at both ends. It is useful when the effect should remain subtle at low speed and approach its maximum softly.

## Velocity Versus Speed

`Get Object Data > Velocity` contains direction and magnitude as XYZ components. When it is connected directly to `Map Range > Value`, EDGE converts it to speed using the vector magnitude, so movement in negative directions does not cancel movement in positive directions.

`Get Object Data > Speed` already returns this scalar magnitude. Prefer `Speed` when possible because it makes the graph's intention explicit:

```text
Get Object Data > Speed → Map Range > Value
```

## Choosing the Source Range

The most common mistake is choosing `From Max` without knowing the object's actual speed.

- If `From Max` is too low, the result reaches `To Max` almost immediately and appears constant.
- If `From Max` is too high, the result barely leaves `To Min` and also appears constant.
- If `Clamp` is enabled, every input above `From Max` produces exactly `To Max`.

For a player whose usual speed is about `4` world units per second, a useful first attempt might be:

```text
From Min = 0
From Max = 4
To Min   = 0
To Max   = 8
```

This produces no automatic ripple at rest and up to eight emissions per second at normal maximum speed.

## Zero and Equal Ranges

If `From Min` and `From Max` are equal, the source range has no width. EDGE resolves this safely to the beginning of the destination range, `To Min`, instead of dividing by zero.

Therefore, this configuration always outputs zero:

```text
From Min = 0
From Max = 0
To Min   = 0
To Max   = 0
```

When connected to `Water Ripple > Emission Frequency`, a result of `0` disables all new automatic ripples. Ripples that already exist remain visible until their own `Fade Out` finishes.

## Reversing a Range

`To Min` may be greater than `To Max`. This inverts the response:

```text
From Min = 0    → To Min = 8
From Max = 1    → To Max = 1
```

The result is a high value while stationary and a lower value while moving. This can be useful for effects that should calm down at speed.

## Water Ripple Example

```text
Get Object Data > Speed
          ↓
Map Range
  From Min = 0
  From Max = 1
  To Min   = 1
  To Max   = 8
  Clamp    = enabled
  Mode     = Linear
          ↓
Water Ripple > Emission Frequency
```

This does not mean the engine creates eight ripples immediately. It means that, at speed `1` or above, the moving object may create at most eight automatic ripples per second, subject to the Water Ripple contact and movement conditions.

## Troubleshooting

If changing `Map Range` seems to do nothing:

1. Confirm that `Result` is connected to the intended input.
2. Remember that a connected input overrides the value displayed inside the destination node.
3. Check whether the live input is always below `From Min` or above `From Max`.
4. Increase `From Max` if the result is always saturated at `To Max`.
5. Decrease `From Max` if the result remains close to `To Min`.
6. Remember that stored ripple properties affect only newly created ripples.
7. When testing `Emission Frequency = 0`, wait for existing ripples to complete `Fade Out`.

## See Also

- [Shader Nodes Overview](/shader-nodes/index)
- [Water Ripple](/shader-nodes/water-ripple)
