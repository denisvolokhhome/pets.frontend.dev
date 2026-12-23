import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Subject, of } from 'rxjs';

import { WeightLogComponent, buildSeries } from './weight-log.component';
import { OffspringWeightService } from '../../services/offspring-weight.service';
import { DataService } from '../../services/data.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../services/confirm.service';

const entry = (o: string, w: string, grams: number, prev: number | null) => ({
  id: `${w}-${o}`, weighing_id: w, offspring_id: o, offspring_name: o, weight: grams, unit: 'g', weight_grams: grams,
  measured_at: w === 'w1' ? '2026-12-18T09:00:00Z' : '2026-12-19T09:00:00Z', note: null as string | null,
  previous_entry_id: null as string | null, previous_weight_grams: prev, previous_measured_at: prev ? '2026-12-18T09:00:00Z' : null,
  delta: prev === null ? null : grams - prev, delta_grams: prev === null ? null : grams - prev,
  delta_percent: prev === null ? null : Math.round(((grams - prev) / prev) * 1000) / 10,
});

const LOG = {
  breeding_id: 42,
  offspring: [
    { offspring_id: 'a', name: 'Red', gender: 'Female', status: 'Available', date_of_birth: '2026-12-01', latest: entry('a', 'w2', 430, 400) },
    { offspring_id: 'b', name: 'Blue', gender: 'Male', status: 'Available', date_of_birth: '2026-12-01', latest: null },
    { offspring_id: 'c', name: 'Old', gender: 'Male', status: 'Sold', date_of_birth: '2026-12-01', latest: null },
  ],
  weighings: [
    { weighing_id: 'w2', breeding_id: 42, measured_at: '2026-12-19T09:00:00Z', entries: [entry('a', 'w2', 430, 400)] },
    { weighing_id: 'w1', breeding_id: 42, measured_at: '2026-12-18T09:00:00Z', entries: [entry('a', 'w1', 400, null)] },
  ],
};

describe('WeightLogComponent', () => {
  let weights: jasmine.SpyObj<OffspringWeightService>;
  let toast: jasmine.SpyObj<ToastService>;

  function create(id = '42', unit: string | null = 'g') {
    if (unit) localStorage.setItem('weight_log_unit', unit);
    else localStorage.removeItem('weight_log_unit');
    weights = jasmine.createSpyObj('OffspringWeightService', ['getLitterLog', 'createWeighing', 'getOffspringHistory', 'updateEntry']);
    weights.getLitterLog.and.returnValue(of(LOG as any));
    weights.createWeighing.and.returnValue(of({ weighing_id: 'w3', breeding_id: 42, measured_at: '', entries: [] } as any));
    toast = jasmine.createSpyObj('ToastService', ['success', 'error', 'warning']);
    const data = jasmine.createSpyObj('DataService', ['getBreeding']);
    data.getBreeding.and.returnValue(of({ description: 'Honey × Rex', parent_pets: [] }));
    TestBed.configureTestingModule({
      imports: [WeightLogComponent],
      providers: [
        { provide: OffspringWeightService, useValue: weights },
        { provide: DataService, useValue: data },
        { provide: ToastService, useValue: toast },
        { provide: ConfirmService, useValue: { isOpen: false } },
        { provide: Router, useValue: { navigate: jasmine.createSpy('navigate') } },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({ id })), snapshot: { queryParamMap: convertToParamMap({}) } },
        },
      ],
    });
    const fixture = TestBed.createComponent(WeightLogComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => localStorage.removeItem('weight_log_unit'));

  it('weighs in pounds until the breeder picks another unit, then remembers it', () => {
    const c = create('42', null);
    expect(c.unit).toBe('lb');
    c.values['b'] = '1.25';
    c.save();
    expect(weights.createWeighing.calls.mostRecent().args[1].unit).toBe('lb');
    c.setUnit('oz');
    expect(localStorage.getItem('weight_log_unit')).toBe('oz');
  });

  it('lists active offspring and hides sold ones until asked', () => {
    const c = create();
    expect(c.rows.map(r => r.name)).toEqual(['Red', 'Blue']);
    expect(c.inactiveCount).toBe(1);
    c.showInactive = true;
    expect(c.rows.length).toBe(3);
  });

  it('previews the change while typing and falls back to the saved change', () => {
    const c = create();
    const red = c.rows[0];
    expect(c.rowChange(red)).toEqual({ grams: 30, percent: 7.5, kind: 'saved' });
    c.values['a'] = '409';
    expect(c.rowChange(red)).toEqual({ grams: -21, percent: -4.9, kind: 'preview' });
    c.values['b'] = '300';
    expect(c.isFirstWeighing(c.rows[1])).toBeTrue();
  });

  it('saves only the entered weights in one request', () => {
    const c = create();
    c.values['b'] = '312,5';
    c.notes['b'] = '  runt ';
    c.save();
    const [id, body] = weights.createWeighing.calls.mostRecent().args;
    expect(id).toBe('42');
    expect(body.unit).toBe('g');
    expect(body.entries).toEqual([{ offspring_id: 'b', weight: 312.5, note: 'runt' }]);
    expect(c.values['b']).toBeUndefined();
    expect(toast.success).toHaveBeenCalled();
  });

  it('corrects an entry in its weighing\'s unit without sending a unit', () => {
    const c = create();
    weights.updateEntry.and.returnValue(of({} as any));
    c.editEntry(LOG.weighings[0].entries[0] as any);
    expect(c.entryDraft?.unit).toBe('g');
    c.entryDraft!.weight = '435';
    c.entryDraft!.note = ' again ';
    c.saveEntry();
    const [id, body] = weights.updateEntry.calls.mostRecent().args;
    expect(id).toBe('w2-a');
    expect(body).toEqual({ weight: 435, note: 'again' });
    expect('unit' in body).toBeFalse();
  });

  it('does not send invalid weights', () => {
    const c = create();
    c.values['a'] = 'abc';
    c.save();
    expect(weights.createWeighing).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });

  it('never calls the API with a non-numeric litter id', () => {
    const c = create('42/../../auth');
    expect(weights.getLitterLog).not.toHaveBeenCalled();
    expect(c.loadError).toBe('This litter was not found.');
  });

  it('previews against the weighing before "Weighed at", like the API', () => {
    const c = create();
    c.values['a'] = '420';
    c.measuredAt = '2026-12-19T00:00'; // between the two weighings (local time; both are UTC 09:00)
    const change = c.rowChange(c.rows[0])!;
    expect(change.kind).toBe('preview');
    expect(change.grams).toBe(20); // vs 400 g on Dec 18, not vs 430 g on Dec 19
  });

  it('drops weights typed into sold rows when they are hidden again', () => {
    const c = create();
    c.toggleInactive();
    c.values['c'] = '500';
    c.toggleInactive();
    expect(c.values['c']).toBeUndefined();
    expect(c.isDirty).toBeFalse();
  });

  it('ignores a late history reply for a puppy that is no longer open', () => {
    const c = create();
    const replies: Record<string, Subject<any>> = { a: new Subject(), b: new Subject() };
    weights.getOffspringHistory.and.callFake((id: string) => replies[id].asObservable());
    c.openHistory(c.rows[0]);
    c.openHistory(c.rows[1]);
    replies['a'].next({ offspring_id: 'a', breeding_id: 42, name: 'Red', entries: [] });
    expect(c.history).toBeNull();
    replies['b'].next({ offspring_id: 'b', breeding_id: 42, name: 'Blue', entries: [] });
    expect(c.history?.offspring_id).toBe('b');
  });

  it('builds oldest-first series for sparklines', () => {
    expect(buildSeries(LOG.weighings as any)).toEqual({ a: [400, 430] });
  });
});
