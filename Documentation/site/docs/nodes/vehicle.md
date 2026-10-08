# Car Logic Node

`CAR` (`EDGE-car`) turns one chassis into a four-wheel car using the bundled Rapier vehicle controller. It works offline in the editor and exported games.

## Quick setup

1. Put the car body mesh in the scene. Connect it to **Chassis**, or attach the logic to that object and leave Chassis empty. The node makes it a Dynamic rigid body if needed.
2. Put four visual wheel objects at their wheel centers and connect **Front Left**, **Front Right**, **Rear Left**, and **Rear Right**. Give the wheel objects **Physics: None**; Rapier simulates the wheels with raycasts, while these objects display their movement. The node can estimate wheel positions from the chassis size when wheel inputs are empty.
3. Connect **Start → Car**. The controller persists and reads the input mappings every physics frame. Connect from **Update** when other nodes change Car settings during play.
4. Use the default `horizontal` and `vertical` input axes (A/D and W/S or arrow keys in a new project). Space is the handbrake when its input is empty.

The chassis faces local **-Z** by default. Change **Forward** to `+Z` if the model points the other way. Front and rear wheel inputs are named relative to that direction. The wheel radius and suspension values use scene units; max speed uses meters per second.

## Script API

JavaScript and Python scripts can configure the same controller with positional arguments. Call `logic.Car.drive(chassis)` once from `start()` for the defaults, or call it again when settings change. The car keeps reading its input mappings each physics frame.

```js
logic.Car.drive(self, frontLeft, frontRight, rearLeft, rearRight);
```

The complete argument order is:

```text
drive(chassis, frontLeft, frontRight, rearLeft, rearRight,
      horizontal, vertical, handbrake, automatic, shiftUp, shiftDown,
      forwardAxis, wheelRadius, suspensionLength, suspensionStiffness,
      suspensionDamping, rollStrength, grip, maxSpeed, acceleration,
      brakeForce, handbrakeForce, maxSteering, steerSpeed)
```

The four wheel references are optional; use `null` in JavaScript or `None` in Python to estimate their positions from the chassis. Defaults match the node: `horizontal`, `vertical`, Space for handbrake, automatic gears enabled, E/Q for manual shifts, `-Z` forward, wheel radius `0.4`, suspension `0.3`, spring `80`, damping `8`, body roll `3`, wheel grip `10`, max speed `30`, acceleration `8`, brake force `1200`, handbrake force `2500`, steer angle `0.55`, and steer speed `4`. The function returns `true` when the vehicle is configured.

## Controls and tuning

- **Automatic** starts enabled. Disable it for five manually selected forward gears. **Shift Up** and **Shift Down** accept actions or Boolean links; when empty, E and Q shift gears. Negative Vertical reverses in either mode.
- **Acceleration** sets the approximate forward force per unit of chassis mass. **Max Speed** limits propulsion. Releasing Vertical lets the car coast with gentle engine braking in automatic mode. **Brake Force** slows the car when Vertical opposes its movement; **Handbrake Force** acts on the rear wheels.
- **Wheel Radius**, **Suspension**, **Spring**, **Damping**, and **Wheel Grip** control the four raycast wheels. **Wheel Grip** sets their traction against the ground: increase it for more grip or lower it for more sliding. **Body Roll** controls how strongly the chassis leans sideways in a curve; set it to zero to disable the added roll moment. **Steer Angle** and **Steer Speed** control the front wheels.
- Horizontal and Vertical accept an input-axis name or a numeric value from another node. Handbrake and shift inputs accept an action name or a Boolean value.

The car uses rear-wheel drive and front-wheel steering. The rear tires have stronger lateral resistance so the rear axle tracks the road through a turn instead of sliding sideways around the chassis center. The visual wheels follow suspension travel, steering, and spin. Place the wheel origins at their centers for correct animation.

## Live outputs

The outputs refresh every physics frame, even when the Car node runs only once from **Start**. **Speed** is horizontal speed in m/s; **Speed (km/h)** is the same value converted to km/h. **Actual Acceleration** is the signed forward acceleration in m/s², measured from the chassis velocity. **Throttle** reports the current Vertical input from -1 to 1. **Engine RPM** is an estimated engine speed that rises with throttle and wheel speed and drops after a gear change. In automatic mode, releasing Vertical lowers RPM gradually while the car coasts: at higher road speeds, the engine stays more coupled to the wheels and RPM falls more slowly; as speed decreases, the transmission downshifts and RPM approaches its 850 RPM idle. In manual mode, the engine stays coupled to wheel speed because the node has no clutch input. **Gear** reports 1–5 or -1 while reversing.

**Slip Angle** is the signed sideways angle in degrees between chassis heading and horizontal motion, from -90° to 90°. Straight forward or reverse movement reads near zero, and it reads zero when nearly stopped. **Grounded** is true when at least one wheel contacts the ground; **Wheel Contacts** reports the count from 0 to 4. For a skid sound, combine a minimum Speed, a threshold on the absolute Slip Angle, and Wheel Contacts greater than zero.
