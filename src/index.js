// lanes-kit: a framework-free UI kit for voice lanes. A live voice orb, helper-model lanes orbiting it,
// a lane rail and a results-blackboard feed. Every renderX(state, t) is pure and returns a string;
// the mountX(el, opts) helpers add the loop, reduced motion and hover pause.
export { ORB_MODE, ORB_STATES, orbMode, renderVoiceOrb, voiceOrbMarks } from './orb.js'
export { ORBIT_R, PERIOD, LOOP, SPLIT_S, VIEW, angularSpeed, lanePeriod, laneSplit, orbitLayout, orbitRadius, renderLaneOrbit, trailPoint } from './orbit.js'
export { TYPE_CPS, badges, laneRow, renderLaneRail, typed } from './rail.js'
export { chainOf, feedFrom, feedInit, feedReduce } from './feed.js'
export { renderBlackboardFeed } from './feedView.js'
export { panelParts, renderCallLine, renderLanesPanel } from './panel.js'
export { CATALOG, EFFORT_PIPS, LANE_STATES, ROLES, inferRole, isLaneStatus, normalize } from './model.js'
export { THEMES, roleTint, stateTone, theme } from './themes.js'
export { createLanesStore, createLoop, mountBlackboardFeed, mountLaneOrbit, mountLaneRail, mountLanesPanel, mountVoiceOrb } from './mount.js'
export { eo, io, prog, spring, win } from './math.js'
export { StaleEpoch, createBlackboard } from './board.js'
