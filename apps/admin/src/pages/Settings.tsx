import { useEffect, useState } from 'react';
import { Banknote, Info, Percent, Store, Truck, Undo2 } from 'lucide-react';
import { checkGstin, checkPhoneAny, checkPincode, digitsOf } from '@store/core';
import { useFeatureFlags, useSaveSettings, useSettings } from '../lib/queries';
import { fieldAttrs, flag, unflag } from '../lib/field-attrs';
import { WhatsAppEventsCard } from '../components/WhatsAppEventsCard';
import { WhatsAppRemindersCard } from '../components/WhatsAppRemindersCard';
import { useAuth } from '../lib/auth';
import type { SellerIdentity } from '../lib/api';
import { BlockSkeleton } from '../components/Skeleton';
import { BRAND_NAME } from '../lib/brand';
import { ConsultationFees } from './consultation/ConsultationFees'; // consultation (client module, see CONSULTATION.md)

const EMPTY_SELLER: SellerIdentity = {
  name: '',
  gstin: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  returnAddressLine1: '',
  returnCity: '',
  returnState: '',
  returnPincode: '',
};

/** The seller fields with a format rule, and the shared check (@store/core) each is held to. */
type CheckedSellerField = 'gstin' | 'phone' | 'pincode' | 'returnPincode';
const SELLER_CHECKS: Record<CheckedSellerField, (value: string) => string | null> = {
  gstin: (v) => checkGstin(v, { required: false }),
  phone: (v) => checkPhoneAny(v, { required: false }),
  pincode: (v) => checkPincode(v, { required: false }),
  returnPincode: (v) => checkPincode(v, { required: false }),
};

export default function Settings() {
  const { role } = useAuth();
  const canEdit = role === 'owner' || role === 'manager';
  // Tax, COD, shipping and seller/pickup identity decide where money and parcels go — owner only
  // (settings.payment on the API). Managers can still change the returns policy.
  const canEditPayment = role === 'owner';

  const { data: settings, isLoading: loading, error: loadError } = useSettings();
  const { data: flags } = useFeatureFlags();
  const codFlagOff = flags?.some((f) => f.key === 'cod' && !f.enabled) ?? false;
  const saveSettings = useSaveSettings();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const [gstRate, setGstRate] = useState('5');
  const [taxInclusive, setTaxInclusive] = useState(true);
  const [codEnabled, setCodEnabled] = useState(true);
  const [codMin, setCodMin] = useState('200');
  const [codMax, setCodMax] = useState('5000');
  const [codAdvance, setCodAdvance] = useState('200');
  const [shipRate, setShipRate] = useState('199');
  const [freePrepaid, setFreePrepaid] = useState(true);
  const [seller, setSeller] = useState<SellerIdentity>(EMPTY_SELLER);
  const [returnsEnabled, setReturnsEnabled] = useState(true);
  const [returnWindow, setReturnWindow] = useState('7');

  const setSellerField = (k: keyof SellerIdentity) => (v: string) =>
    setSeller((prev) => ({ ...prev, [k]: v }));
  /** The shared check for a seller field, applied when the field is left so a typo shows before save. */
  const checkSellerField = (k: CheckedSellerField) => (e: React.FocusEvent<HTMLInputElement>) =>
    e.currentTarget.setCustomValidity(SELLER_CHECKS[k](e.currentTarget.value) ?? '');

  // Seed once when settings first arrive — not on every background refetch, or an in-progress
  // edit (e.g. after the window regains focus) would get silently overwritten mid-editing.
  useEffect(() => {
    if (!settings) return;
    setGstRate(String(settings.tax.gstRate));
    setTaxInclusive(settings.tax.inclusive);
    setCodEnabled(settings.cod.enabled);
    setCodMin(String(Math.round(settings.cod.minOrderAmount / 100)));
    setCodMax(String(Math.round(settings.cod.maxOrderAmount / 100)));
    setCodAdvance(String(Math.round(settings.cod.advanceAmount / 100)));
    setShipRate(String(Math.round(settings.shipping.rateAmount / 100)));
    setFreePrepaid(settings.shipping.freePrepaid);
    setSeller({ ...EMPTY_SELLER, ...settings.seller });
    setReturnsEnabled(settings.returns?.enabled ?? true);
    setReturnWindow(String(settings.returns?.windowDays ?? 7));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!settings]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    setOk('');
    const form = e.currentTarget;
    // The form is `noValidate`: the script-side rules are flagged on their controls first, then
    // checkValidity reports every broken control (native rule or flag) and lib/inline-validation
    // shows each message under its field.
    const gstinProblem = SELLER_CHECKS.gstin(seller.gstin);
    for (const k of Object.keys(SELLER_CHECKS) as CheckedSellerField[]) flag(form, k, SELLER_CHECKS[k](seller[k]));
    const codMinOverMax = Number(codMin) > Number(codMax);
    flag(form, 'codMax', codMinOverMax ? `Must be at least the minimum, ₹${Number(codMin).toLocaleString('en-IN')}.` : null);
    flag(
      form,
      'codAdvance',
      Number(codAdvance) > Number(codMin)
        ? `Cannot be more than the minimum COD order value, ₹${Number(codMin).toLocaleString('en-IN')}.`
        : null,
    );
    if (!form.checkValidity()) {
      if (gstinProblem) setErr('GSTIN looks invalid — carriers reject consignments with a malformed GSTIN.');
      else if (codMinOverMax) setErr('Min order value for COD can’t be greater than the max.');
      else setErr('Check the highlighted fields.');
      form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
      return;
    }
    try {
      const returns = { enabled: returnsEnabled, windowDays: Number(returnWindow) };
      if (!canEditPayment) {
        // Sending the other sections, even unchanged, would be refused as a whole.
        await saveSettings.mutateAsync({ returns });
        setOk('Settings saved.');
        return;
      }
      await saveSettings.mutateAsync({
        tax: { gstRate: Number(gstRate), inclusive: taxInclusive },
        cod: {
          enabled: codEnabled,
          minOrderAmount: Math.round(Number(codMin) * 100),
          maxOrderAmount: Math.round(Number(codMax) * 100),
          advanceAmount: Math.round(Number(codAdvance) * 100),
        },
        shipping: { rateAmount: Math.round(Number(shipRate) * 100), freePrepaid },
        seller: { ...seller, gstin: seller.gstin.toUpperCase() },
        returns,
      });
      setOk('Settings saved.');
    } catch (e2) {
      setErr(String(e2));
    }
  }

  const saving = saveSettings.isPending;

  if (loading) {
    return (
      <>
        <div className="topbar">
          <h1>Settings</h1>
        </div>
        <BlockSkeleton lines={6} />
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>Settings</h1>
        {/* Outside the disabled <fieldset> now, so the two guards it used to inherit — read-only
            access and an in-flight save — are stated here instead. */}
        {canEdit && (
          <div className="topbar-actions">
            <button className="btn btn-primary" form="settings-form" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        )}
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}
      {!canEdit && (
        <p className="muted">You have read-only access. Ask an owner or manager to make changes.</p>
      )}
      {canEdit && !canEditPayment && (
        <p className="muted">
          You can change the returns policy. Tax, COD, shipping, seller and return-address details
          can only be changed by an owner.
        </p>
      )}

      <WhatsAppEventsCard canEdit={canEdit} />
      <WhatsAppRemindersCard canEdit={canEdit} />
      {/* consultation (client module, see CONSULTATION.md) */}
      <ConsultationFees canEdit={canEdit} />

      <fieldset disabled={!canEdit || saving} style={{ border: 'none', padding: 0, margin: 0 }}>
        <form id="settings-form" onSubmit={save} noValidate>
          <fieldset disabled={!canEditPayment} style={{ border: 'none', padding: 0, margin: 0 }}>
          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Percent className="sec-ico" size={18} aria-hidden="true" />
              Tax (GST)
            </h3>
            <div className="row">
              <div className="field">
                <label>GST rate %</label>
                <input
                  className="input"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={gstRate}
                  onChange={(e) => setGstRate(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Prices are</label>
                <select
                  value={taxInclusive ? 'incl' : 'excl'}
                  onChange={(e) => setTaxInclusive(e.target.value === 'incl')}
                >
                  <option value="incl">Tax-inclusive</option>
                  <option value="excl">Tax-exclusive</option>
                </select>
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Banknote className="sec-ico" size={18} aria-hidden="true" />
              Cash on delivery
            </h3>
            {codFlagOff && (
              <p className="note">
                <Info size={16} aria-hidden="true" style={{ flex: 'none', marginTop: 1 }} />
                Cash on delivery is switched off for this store, so checkout doesn’t offer it. These
                limits apply once your developer switches it on.
              </p>
            )}
            <div className="row">
              <div className="field">
                <label>COD available</label>
                <select
                  value={codEnabled ? 'yes' : 'no'}
                  onChange={(e) => setCodEnabled(e.target.value === 'yes')}
                >
                  <option value="yes">Enabled</option>
                  <option value="no">Disabled</option>
                </select>
              </div>
              <div className="field">
                <label>Min order value for COD ₹</label>
                <input
                  className="input"
                  name="codMin"
                  type="number"
                  min="0"
                  step="1"
                  value={codMin}
                  onChange={(e) => {
                    // The max and advance limits are relative to this one, so their flags lapse too.
                    const form = e.currentTarget.form;
                    if (form) {
                      flag(form, 'codMax', null);
                      flag(form, 'codAdvance', null);
                    }
                    setCodMin(e.target.value);
                  }}
                  required
                />
              </div>
              <div className="field">
                <label>Max order value for COD ₹</label>
                <input
                  className="input"
                  name="codMax"
                  type="number"
                  min="0"
                  step="1"
                  value={codMax}
                  onChange={(e) => {
                    unflag(e);
                    setCodMax(e.target.value);
                  }}
                  required
                />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>COD advance paid online ₹</label>
                <input
                  className="input"
                  name="codAdvance"
                  type="number"
                  min="0"
                  step="1"
                  value={codAdvance}
                  onChange={(e) => {
                    unflag(e);
                    setCodAdvance(e.target.value);
                  }}
                  required
                />
                <span className="muted" style={{ fontSize: 13 }}>
                  Charged via Razorpay before a COD order is confirmed; the courier only collects
                  the remainder. Set to 0 to accept COD on trust with no upfront payment.
                </span>
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Truck className="sec-ico" size={18} aria-hidden="true" />
              Shipping
            </h3>
            <div className="row">
              <div className="field">
                <label>Standard shipping rate ₹</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  value={shipRate}
                  onChange={(e) => setShipRate(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Free shipping on prepaid</label>
                <select
                  value={freePrepaid ? 'yes' : 'no'}
                  onChange={(e) => setFreePrepaid(e.target.value === 'yes')}
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            </div>
          </div>

          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Store className="sec-ico" size={18} aria-hidden="true" />
              Seller of record
            </h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              Printed on shipping labels and sent to the carrier on every consignment. A valid GSTIN
              is required for e-waybill shipments (order value above ₹50,000).
            </p>
            <div className="row">
              <div className="field">
                <label>Legal / trade name</label>
                <input
                  className="input"
                  maxLength={120}
                  value={seller.name}
                  onChange={(e) => setSellerField('name')(e.target.value)}
                  placeholder={BRAND_NAME}
                />
              </div>
              <div className="field">
                <label>GSTIN</label>
                {/* Shape from the shared pattern as you type; the check character is verified on blur and save. */}
                <input
                  className="input"
                  name="gstin"
                  {...fieldAttrs.gstin}
                  value={seller.gstin}
                  onChange={(e) => {
                    unflag(e);
                    setSellerField('gstin')(e.target.value.toUpperCase());
                  }}
                  onBlur={checkSellerField('gstin')}
                  placeholder="21ABCDE1234F1Z5"
                />
              </div>
              <div className="field">
                <label>Phone</label>
                <input
                  className="input"
                  name="phone"
                  {...fieldAttrs.phone}
                  value={seller.phone}
                  onChange={(e) => {
                    unflag(e);
                    setSellerField('phone')(e.target.value);
                  }}
                  onBlur={checkSellerField('phone')}
                />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>Address line 1</label>
                <input
                  className="input"
                  maxLength={200}
                  autoComplete="address-line1"
                  value={seller.addressLine1}
                  onChange={(e) => setSellerField('addressLine1')(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Address line 2</label>
                <input
                  className="input"
                  maxLength={200}
                  autoComplete="address-line2"
                  value={seller.addressLine2}
                  onChange={(e) => setSellerField('addressLine2')(e.target.value)}
                />
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>City</label>
                <input
                  className="input"
                  maxLength={80}
                  autoComplete="address-level2"
                  value={seller.city}
                  onChange={(e) => setSellerField('city')(e.target.value)}
                />
              </div>
              <div className="field">
                <label>State</label>
                <input
                  className="input"
                  maxLength={80}
                  autoComplete="address-level1"
                  value={seller.state}
                  onChange={(e) => setSellerField('state')(e.target.value)}
                />
              </div>
              <div className="field">
                <label>PIN code</label>
                <input
                  className="input"
                  name="pincode"
                  {...fieldAttrs.pincode}
                  value={seller.pincode}
                  onChange={(e) => {
                    unflag(e);
                    setSellerField('pincode')(digitsOf(e.target.value).slice(0, 6));
                  }}
                  onBlur={checkSellerField('pincode')}
                />
              </div>
            </div>
          </div>
          </fieldset>

          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Undo2 className="sec-ico" size={18} aria-hidden="true" />
              Returns
            </h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
              Where reverse pickups are delivered back to. Leave blank to reuse the seller address
              above.{' '}
              {settings?.carrier?.canBook ? (
                <>
                  {settings.carrier.name} is connected (pickup location{' '}
                  <b>{settings.carrier.pickupLocation}</b>) — approvals book a reverse pickup
                  automatically.
                </>
              ) : (
                <>No shipping carrier is set up — returns will be approved for manual collection.</>
              )}
            </p>
            <div className="row">
              <div className="field">
                <label>Returns accepted</label>
                <select
                  value={returnsEnabled ? 'yes' : 'no'}
                  onChange={(e) => setReturnsEnabled(e.target.value === 'yes')}
                >
                  <option value="yes">Enabled</option>
                  <option value="no">Disabled</option>
                </select>
              </div>
              <div className="field">
                <label>Return window (days from delivery)</label>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="90"
                  value={returnWindow}
                  onChange={(e) => setReturnWindow(e.target.value)}
                  required
                />
              </div>
            </div>
            <fieldset disabled={!canEditPayment} style={{ border: 'none', padding: 0, margin: 0 }}>
            <div className="row">
              <div className="field">
                <label>Return address line 1</label>
                <input
                  className="input"
                  maxLength={200}
                  value={seller.returnAddressLine1}
                  onChange={(e) => setSellerField('returnAddressLine1')(e.target.value)}
                  placeholder="Same as seller address"
                />
              </div>
              <div className="field">
                <label>City</label>
                <input
                  className="input"
                  maxLength={80}
                  value={seller.returnCity}
                  onChange={(e) => setSellerField('returnCity')(e.target.value)}
                />
              </div>
              <div className="field">
                <label>State</label>
                <input
                  className="input"
                  maxLength={80}
                  value={seller.returnState}
                  onChange={(e) => setSellerField('returnState')(e.target.value)}
                />
              </div>
              <div className="field">
                <label>PIN code</label>
                <input
                  className="input"
                  name="returnPincode"
                  {...fieldAttrs.pincode}
                  value={seller.returnPincode}
                  onChange={(e) => {
                    unflag(e);
                    setSellerField('returnPincode')(digitsOf(e.target.value).slice(0, 6));
                  }}
                  onBlur={checkSellerField('returnPincode')}
                />
              </div>
            </div>
            </fieldset>
          </div>

        </form>
      </fieldset>
    </>
  );
}
