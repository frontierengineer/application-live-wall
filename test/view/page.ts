import type { PanelContext } from '../../../application';
import { mountWall } from '../../src/view/wall.ts';
import { FakeInstallation } from '../fake.ts';

// What a test page runs. The page itself holds one fake installation; each frame in it is one screen of that
// installation, with the Design System and this bundle of its own, as a view frame has.
const held = new FakeInstallation();

Object.assign(window, {
  held,
  mount: (surfaceId: string) => { void mountWall((window.parent as unknown as { held: FakeInstallation }).held.panel(surfaceId) as PanelContext); },
});
