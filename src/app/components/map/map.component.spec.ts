import { MapComponent } from './map.component';

describe('MapComponent.markerLabel (BR-08)', () => {
  it('names a marker after the breeder, the breeds and the rounded distance', () => {
    const label = MapComponent.markerLabel({
      id: 'b1',
      position: { latitude: 0, longitude: 0 },
      breeder: {
        location_id: 1, user_id: 'b1', breeder_name: 'Blue Ridge Labs', latitude: 0, longitude: 0, distance: 26.6,
        available_breeds: [
          { breed_id: 7, breed_name: 'Labrador Retriever', breed_kind: 'dog', pet_count: 2 },
          { breed_id: 8, breed_name: 'Golden Retriever', breed_kind: 'dog', pet_count: 1 },
        ],
        thumbnail_url: null, location_description: null, rating: null, review_count: 0,
      } as any,
    });
    expect(label).toBe('Blue Ridge Labs, Labrador Retriever, Golden Retriever, about 27 mi away');
  });
});

describe('MapComponent.clusterIcon', () => {
  it('is one size per count range', () => {
    expect([2, 9, 10, 99, 100, 2500].map(MapComponent.clusterSize)).toEqual([40, 40, 48, 48, 56, 56]);
  });

  it('is a square icon anchored at its centre, holding the count in a disc', () => {
    const icon = MapComponent.clusterIcon(12);
    expect(icon.options.iconSize).toEqual([48, 48]);
    expect(icon.options.iconAnchor).toBeUndefined(); // Leaflet centres it
    expect(icon.options.className).toBe('breedly-cluster');
    expect(icon.options.html).toBe('<div class="breedly-cluster__disc"><span>12</span></div>');
  });
});
