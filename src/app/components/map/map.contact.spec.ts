import { MapComponent } from './map.component';

describe('MapComponent popup Contact', () => {
  let map: MapComponent;

  beforeEach(() => {
    map = new MapComponent({ run: (fn: () => void) => fn(), runOutsideAngular: (fn: () => void) => fn() } as any);
  });

  it('offers Contact on every breeder popup to guests', () => {
    expect(map.showContactFor('b1')).toBeTrue();
  });

  it('offers Contact to a signed-in breeder on another breeder\'s popup', () => {
    map.ownUserId = 'b2';
    expect(map.showContactFor('b1')).toBeTrue();
  });

  it('hides Contact on the signed-in breeder\'s own popup', () => {
    map.ownUserId = 'b1';
    expect(map.showContactFor('b1')).toBeFalse();
  });
});
