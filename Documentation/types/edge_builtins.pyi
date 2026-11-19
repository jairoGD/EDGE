from typing import TypeVar
from edge import EdgeScriptOwner, EdgeStateMachineAPI

_EdgeLerpT = TypeVar("_EdgeLerpT")

self: EdgeScriptOwner
state: EdgeStateMachineAPI

def call(scriptPath: str) -> None: ...
def lerp(start: _EdgeLerpT, end: _EdgeLerpT, amount: float) -> _EdgeLerpT:
    """Return a new value interpolated between matching numbers or vectors."""
    ...
def doOnce(key: str | float | None = ..., options: object = ...) -> bool: ...
def resetDoOnce(key: str | float | None = ...) -> bool: ...
def wait(timeMs: float = ..., key: object = ..., options: object = ...) -> bool:
    """Non-blocking millisecond delay. In update/fixedUpdate, False until ready, then True until resetWait(key). With repeat=True, True immediately, then enforce a cooldown between successful calls in any event.

    Example in update():
        if wait(500, "spawn"):
            print("Spawn")
            resetWait("spawn")
    In start/On Click without repeat, the function restarts once after the delay; place side effects after the wait condition. Repeat mode does not restart it.
    """
    ...


def resetWait(key: str = ...) -> bool:
    """Clear the keyed wait timer; the next wait with that key starts a new countdown. Defaults to "default"."""
    ...


def setLogicState(stateName: str, target: object = ..., logicPath: str = ...) -> bool: ...
def getLogicState(target: object = ..., logicPath: str = ...) -> str: ...
def setGlobalLogicState(stateName: str) -> bool: ...
def getGlobalLogicState() -> str: ...
