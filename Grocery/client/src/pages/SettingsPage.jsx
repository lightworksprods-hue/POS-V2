import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import AlertToast from '../components/AlertToast';
import { formatCurrency, formatDateTime } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

const eanParity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const eanLeft = { L: ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], G: ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'] };
const eanRight = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];

function customerBarcodeSvg(value, showValue = true) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 13) return `<div class="barcode-fallback">${value || ''}</div>`;
  const parity = eanParity[Number(digits[0])];
  let pattern = '101';
  for (let index = 1; index <= 6; index += 1) pattern += eanLeft[parity[index - 1]][Number(digits[index])];
  pattern += '01010';
  for (let index = 7; index <= 12; index += 1) pattern += eanRight[Number(digits[index])];
  pattern += '101';
  const bars = [...pattern].map((bit, index) => bit === '1' ? `<rect x="${index * 2}" y="0" width="2" height="82" />` : '').join('');
  return `<svg class="barcode-svg" viewBox="0 0 ${pattern.length * 2} ${showValue ? 100 : 82}" role="img" aria-label="Customer barcode"><g fill="#111">${bars}</g>${showValue ? `<text x="${pattern.length}" y="98" text-anchor="middle">${value}</text>` : ''}</svg>`;
}

function printCustomerBarcode(customer) {
  const printWindow = window.open('', '_blank', 'width=520,height=420');
  if (!printWindow) return;
  printWindow.document.write(`<!doctype html><html><head><title>Customer Barcode</title><style>body{font-family:Arial,sans-serif;margin:24px;text-align:center;color:#111}.label{width:360px;margin:auto;padding:18px;border:1px dashed #999}.barcode-svg{display:block;width:100%;height:82px;margin:0 auto}@media print{body{margin:0}.label{border:0}}</style></head><body><div class="label">${customerBarcodeSvg(customer.barcode, false)}</div><script>window.onload=()=>{window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
  printWindow.document.close();
}

export default function SettingsPage({ storeInfo, onStoreUpdate, onNavigate, initialTab = 'store' }) {
  const { isSuperAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState(() => initialTab || localStorage.getItem('mona-settings-tab') || 'store'); // 'store' | 'users' | 'devices' | 'customers' | 'rewards' | 'subscriptions'
  const [formData, setFormData] = useState({
    storeName: '',
    storeAddress: '',
    phone: '',
    taxRate: '0.00',
    currencySymbol: '₱',
    receiptFooter: '',
    receiptPaperWidth: '80mm',
    loyaltyPointsPerHundred: '1.00',
    maxProducts: '0',
    maxCustomers: '0',
    maxLoyaltyRewards: '0',
    currentRefundManagerPin: '',
    refundManagerPin: '',
  });

  // User Management State
  const [users, setUsers] = useState([]);
  const [devices, setDevices] = useState([]);
  const [deviceToReject, setDeviceToReject] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerForm, setCustomerForm] = useState({ fullName: '', phone: '' });
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [products] = useState([]);
  const [rewards, setRewards] = useState([]);
  const [rewardsModalOpen, setRewardsModalOpen] = useState(false);
  const [subscriptionPayments, setSubscriptionPayments] = useState([]);
  const [subscriptionAdmins, setSubscriptionAdmins] = useState([]);
  const now = new Date();
  const [subscriptionForm, setSubscriptionForm] = useState({ adminId: '', amount: '650', billingYear: String(now.getFullYear()), billingMonth: String(now.getMonth() + 1), paidAt: now.toISOString().slice(0, 10), notes: '' });
  const [rewardForm, setRewardForm] = useState({ name: '', description: '', imageUrl: '', pointsCost: '', stockQuantity: '0' });
  const [newUser, setNewUser] = useState({
    username: '',
    fullName: '',
    email: '',
    password: '',
    role: 'CASHIER',
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (storeInfo) {
      setFormData({
        storeName: storeInfo.storeName || '',
        storeAddress: storeInfo.storeAddress || '',
        phone: storeInfo.phone || '',
        taxRate: (storeInfo.taxRate || 0).toString(),
        currencySymbol: storeInfo.currencySymbol || '₱',
        receiptFooter: storeInfo.receiptFooter || '',
        receiptPaperWidth: storeInfo.receiptPaperWidth || '80mm',
        loyaltyPointsPerHundred: (storeInfo.loyaltyPointsPerHundred ?? 1).toString(),
        maxProducts: String(storeInfo.maxProducts ?? 0),
        maxCustomers: String(storeInfo.maxCustomers ?? 0),
        maxLoyaltyRewards: String(storeInfo.maxLoyaltyRewards ?? 0),
        currentRefundManagerPin: '',
        refundManagerPin: '',
      });
    }
  }, [storeInfo]);

  useEffect(() => {
    localStorage.setItem('mona-settings-tab', activeTab);
    if (isSuperAdmin && !['store', 'customers', 'subscriptions'].includes(activeTab)) setActiveTab('store');
    if (activeTab === 'users') loadUsers();
    if (activeTab === 'devices') loadDevices();
    if (activeTab === 'customers') loadCustomers();
    if (activeTab === 'rewards') loadRewards();
    if (activeTab === 'subscriptions') loadSubscriptions();
  }, [activeTab]);

  useEffect(() => {
    if (initialTab && initialTab !== activeTab) setActiveTab(initialTab);
  }, [initialTab]);

  const loadUsers = async () => {
    try {
      const res = await api.getUsers();
      setUsers(res.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadSubscriptions = async () => {
    try {
      const [paymentResponse, userResponse] = await Promise.all([api.getSubscriptionPayments(), api.getUsers()]);
      const admins = (userResponse.data || []).filter((user) => user.role === 'ADMIN');
      setSubscriptionPayments(paymentResponse.data || []);
      setSubscriptionAdmins(admins);
      setSubscriptionForm((current) => ({ ...current, adminId: current.adminId || admins[0]?.id || '' }));
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load subscription records');
    }
  };

  const handleRecordSubscription = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    try {
      await api.recordSubscriptionPayment(subscriptionForm);
      setSuccessMessage('Subscription payment recorded successfully.');
      loadSubscriptions();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to record subscription payment');
    }
  };

  const loadDevices = async () => {
    try {
      const res = await api.getDevices();
      setDevices(res.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load authorized devices');
    }
  };

  const loadCustomers = async (search = customerSearch) => {
    try {
      const res = await api.getCustomers(search);
      setCustomers(res.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load customers');
    }
  };

  const handleCreateCustomer = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    try {
      await api.createCustomer(customerForm);
      setCustomerForm({ fullName: '', phone: '' });
      setSuccessMessage('Customer added to the loyalty program.');
      loadCustomers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to add customer');
    }
  };

  const loadRewards = async () => {
    try {
      const rewardResponse = await api.getLoyaltyRewards();
      setRewards(rewardResponse.data || []);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to load loyalty rewards');
    }
  };

  const handleCreateReward = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    try {
      await api.createLoyaltyReward(rewardForm);
      setRewardForm({ name: '', description: '', imageUrl: '', pointsCost: '', stockQuantity: '0' });
      setSuccessMessage('Loyalty reward added.');
      loadRewards();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to add loyalty reward');
    }
  };

  const handleToggleReward = async (reward) => {
    try {
      await api.updateLoyaltyReward(reward.id, { isActive: !reward.isActive });
      loadRewards();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update loyalty reward');
    }
  };

  const handleDeleteReward = async (reward) => {
    if (!window.confirm(`Remove ${reward.name || reward.product?.name || 'this reward'} from the rewards catalog?`)) return;
    try {
      await api.deleteLoyaltyReward(reward.id);
      setSuccessMessage('Loyalty reward removed.');
      loadRewards();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to remove loyalty reward');
    }
  };

  const handleRewardImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Please choose an image file.');
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      setErrorMessage('Reward images must be 1.5 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setRewardForm((current) => ({ ...current, imageUrl: String(reader.result || '') }));
    reader.readAsDataURL(file);
  };

  const updateDevice = async (device, changes) => {
    try {
      await api.updateDevice(device.id, changes);
      setSuccessMessage(changes.isAuthorized ? `Device "${device.name}" authorized.` : `Device "${device.name}" revoked.`);
      loadDevices();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update device');
    }
  };

  const rejectDevice = async (device) => {
    setDeviceToReject(device);
  };

  const confirmRejectDevice = async () => {
    if (!deviceToReject) return;
    const device = deviceToReject;
    setDeviceToReject(null);
    try {
      await api.rejectDevice(device.id);
      setSuccessMessage(`Device "${device.name}" rejected.`);
      loadDevices();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to reject device');
    }
  };

  const handleStoreSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await api.updateSettings(formData);
      setSuccessMessage('Store settings updated successfully.');
      if (onStoreUpdate) onStoreUpdate(res.data);
    } catch (err) {
      setErrorMessage(err.message || 'Error updating settings');
    }
  };

  const handleSystemToggle = async () => {
    const nextStatus = storeInfo?.systemActive === false;
    const action = nextStatus ? 'activate' : 'deactivate';
    if (!window.confirm(`Are you sure you want to ${action} the POS system?`)) return;
    try {
      const res = await api.updateSystemStatus(nextStatus);
      setSuccessMessage(res.message || `System ${nextStatus ? 'activated' : 'deactivated'}.`);
      if (onStoreUpdate) onStoreUpdate(res.data);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to change system status');
    }
  };

  const handleLimitsSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    try {
      const res = await api.updateLimits({
        maxProducts: Number(formData.maxProducts),
        maxCustomers: Number(formData.maxCustomers),
        maxLoyaltyRewards: Number(formData.maxLoyaltyRewards),
      });
      setSuccessMessage('Admin limits updated successfully.');
      onStoreUpdate?.(res.data);
    } catch (err) {
      setErrorMessage(err.message || 'Unable to update admin limits.');
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');
    try {
      await api.createUser(newUser);
      setSuccessMessage(`User "${newUser.username}" created successfully.`);
      setNewUser({
        username: '',
        fullName: '',
        email: '',
        password: '',
        role: 'CASHIER',
      });
      loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to create user');
    }
  };

  const handleToggleUser = async (user) => {
    try {
      await api.updateUser(user.id, { isActive: !user.isActive });
      loadUsers();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update user status');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="pos-panel-header" style={{ borderRadius: 'var(--radius-sm)' }}>
        <h1 className="pos-panel-title" style={{ fontSize: '18px' }}>Store Settings & Administration</h1>
        <div className="settings-tab-list">
          {onNavigate && <button
            type="button"
            className="btn btn-secondary btn-sm settings-transactions-link"
            onClick={() => onNavigate('transactions')}
          >
            Transactions
          </button>}
          <button
            className={`btn ${activeTab === 'store' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('store')}
          >
            Store Information
          </button>
          {isSuperAdmin && <button
            className={`btn ${activeTab === 'subscriptions' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('subscriptions')}
          >
            Subscriptions
          </button>}
          {!isSuperAdmin && <button
            className={`btn ${activeTab === 'users' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('users')}
          >
            User Accounts
          </button>}
          {!isSuperAdmin && <button
            className={`btn ${activeTab === 'devices' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('devices')}
          >
            Authorized Devices
          </button>}
          <button
            className={`btn ${activeTab === 'customers' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('customers')}
          >
            Customers & Loyalty
          </button>
          {!isSuperAdmin && <button
            className={`btn ${activeTab === 'rewards' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
            onClick={() => setActiveTab('rewards')}
          >
            Rewards Catalog
          </button>}
        </div>
      </div>

      {errorMessage && <AlertToast type="error" message={errorMessage} onClose={() => setErrorMessage('')} />}
      {successMessage && <AlertToast message={successMessage} onClose={() => setSuccessMessage('')} />}

      {/* TAB 1: STORE SETTINGS */}
      {activeTab === 'store' && (
        <div className="pos-panel" style={{ maxWidth: '600px', margin: '0 auto', width: '100%' }}>
          <div className="pos-panel-header">
            <span className="pos-panel-title">Store & Receipt Configuration</span>
          </div>
          <form onSubmit={handleStoreSubmit} style={{ padding: '20px' }}>
            {isSuperAdmin && (
              <div className={`system-control-card ${storeInfo?.systemActive === false ? 'is-inactive' : ''}`}>
                <div>
                  <strong>System control</strong>
                  <p>{storeInfo?.systemActive === false ? 'The POS is deactivated for admins and cashiers.' : 'The POS is currently active.'}</p>
                </div>
                <button type="button" className={storeInfo?.systemActive === false ? 'btn btn-primary' : 'btn btn-danger'} onClick={handleSystemToggle}>
                  {storeInfo?.systemActive === false ? 'Activate system' : 'Deactivate system'}
                </button>
              </div>
            )}
            <div className="form-group">
              <label className="field-label">Store Name</label>
              <input
                type="text"
                required
                className="form-control"
                value={formData.storeName}
                onChange={(e) => setFormData({ ...formData, storeName: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="field-label">Store Address</label>
              <input
                type="text"
                required
                className="form-control"
                value={formData.storeAddress}
                onChange={(e) => setFormData({ ...formData, storeAddress: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="field-label">Store Phone / Contact</label>
              <input
                type="text"
                className="form-control"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="field-label">Terminal Activation Date</label>
              <div className="terminal-activation-date" aria-label="Terminal Activation Date">
                {storeInfo?.posCreationDate
                  ? new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(storeInfo.posCreationDate))
                  : 'May 31, 2026'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div className="form-group">
                <label className="field-label">Tax Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-control"
                  value={formData.taxRate}
                  onChange={(e) => setFormData({ ...formData, taxRate: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="field-label">Currency Symbol</label>
                <input
                  type="text"
                  className="form-control"
                  value={formData.currencySymbol}
                  onChange={(e) => setFormData({ ...formData, currencySymbol: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="field-label">Receipt Footer Message</label>
              <textarea
                rows="2"
                className="form-control"
                value={formData.receiptFooter}
                onChange={(e) => setFormData({ ...formData, receiptFooter: e.target.value })}
              />
            </div>

            <div className="receipt-settings-card">
              <div>
                <strong>Receipt Printing</strong>
                <p>Choose the paper width used by your thermal printer. Printing uses the computer's default printer automatically.</p>
              </div>
              <label className="field-label">Paper size
                <select
                  className="form-control"
                  value={formData.receiptPaperWidth}
                  onChange={(e) => setFormData({ ...formData, receiptPaperWidth: e.target.value })}
                >
                  <option value="58mm">58 mm thermal</option>
                  <option value="80mm">80 mm thermal</option>
                  <option value="A4">A4 / office printer</option>
                </select>
              </label>
            </div>

            <div className="loyalty-settings-card">
              <div>
                <strong>Customer Loyalty Points</strong>
                <p>Cashiers can enter a customer's phone number at checkout. Points are awarded from the final sale total.</p>
              </div>
              <label className="field-label">Points per ₱100 spent
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="form-control"
                  value={formData.loyaltyPointsPerHundred}
                  onChange={(e) => setFormData({ ...formData, loyaltyPointsPerHundred: e.target.value })}
                />
              </label>
            </div>

            {isSuperAdmin && (
              <div className="system-limits-card">
                <div>
                  <strong>Admin limits</strong>
                  <p>Control how many catalog and loyalty records admins can create. Enter 0 for unlimited.</p>
                </div>
                <div className="system-limits-grid">
                  <label className="field-label">Maximum products
                    <input type="number" min="0" step="1" className="form-control" value={formData.maxProducts} onChange={(e) => setFormData({ ...formData, maxProducts: e.target.value })} />
                  </label>
                  <label className="field-label">Maximum customers
                    <input type="number" min="0" step="1" className="form-control" value={formData.maxCustomers} onChange={(e) => setFormData({ ...formData, maxCustomers: e.target.value })} />
                  </label>
                  <label className="field-label">Maximum loyalty rewards
                    <input type="number" min="0" step="1" className="form-control" value={formData.maxLoyaltyRewards} onChange={(e) => setFormData({ ...formData, maxLoyaltyRewards: e.target.value })} />
                  </label>
                </div>
                <button type="button" className="btn btn-secondary" onClick={handleLimitsSubmit}>Save admin limits</button>
              </div>
            )}

            <div className="system-limits-card refund-approval-card">
              <div>
                <strong>Refund approval</strong>
                <p>Cashiers must enter this 6-digit PIN before processing a refund. {storeInfo?.refundManagerPinSet ? 'Enter the current PIN before replacing it with a new one.' : 'No PIN is saved yet.'}</p>
              </div>
              {storeInfo?.refundManagerPinSet && (
                <label className="field-label">Current Store Manager PIN
                  <input type="password" inputMode="numeric" maxLength="6" pattern="[0-9]{6}" required={Boolean(formData.refundManagerPin)} className="form-control" value={formData.currentRefundManagerPin} onChange={(e) => setFormData({ ...formData, currentRefundManagerPin: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="Enter current 6 digits" />
                </label>
              )}
              <label className="field-label">{storeInfo?.refundManagerPinSet ? 'New Store Manager PIN' : 'Store Manager PIN'}
                <input type="password" inputMode="numeric" maxLength="6" pattern="[0-9]{6}" className="form-control" value={formData.refundManagerPin} onChange={(e) => setFormData({ ...formData, refundManagerPin: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder={storeInfo?.refundManagerPinSet ? 'Enter new 6 digits' : 'Enter 6 digits'} />
              </label>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '10px' }}>
              Save Settings
            </button>
          </form>
        </div>
      )}

      {activeTab === 'subscriptions' && isSuperAdmin && (
        <div className="subscription-layout">
          <div className="pos-panel">
            <div className="pos-panel-header"><span className="pos-panel-title">Record monthly payment</span></div>
            <form onSubmit={handleRecordSubscription} className="subscription-form" style={{ padding: '18px' }}>
              <p style={{ marginTop: 0 }}>Due every 20th day of the month. The standard plan is ₱650.</p>
              <label className="field-label">Administrator<select className="form-control" required value={subscriptionForm.adminId} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, adminId: e.target.value })}><option value="">Select administrator</option>{subscriptionAdmins.map((admin) => <option key={admin.id} value={admin.id}>{admin.fullName} ({admin.username})</option>)}</select></label>
              <label className="field-label">Amount<input className="form-control" type="number" min="0.01" step="0.01" required value={subscriptionForm.amount} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, amount: e.target.value })} /></label>
              <label className="field-label">Billing month<input className="form-control" type="month" required value={`${subscriptionForm.billingYear}-${String(subscriptionForm.billingMonth).padStart(2, '0')}`} onChange={(e) => { const [year, month] = e.target.value.split('-'); setSubscriptionForm({ ...subscriptionForm, billingYear: year, billingMonth: month }); }} /></label>
              <label className="field-label">Date paid<input className="form-control" type="date" required value={subscriptionForm.paidAt} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, paidAt: e.target.value })} /></label>
              <label className="field-label">Notes<textarea className="form-control" rows="2" value={subscriptionForm.notes} onChange={(e) => setSubscriptionForm({ ...subscriptionForm, notes: e.target.value })} /></label>
              <button className="btn btn-primary" type="submit" style={{ width: '100%', marginTop: '10px' }}>Save payment record</button>
            </form>
          </div>
          <div className="pos-panel">
            <div className="pos-panel-header"><span className="pos-panel-title">Payment records</span><button className="btn btn-secondary btn-sm" onClick={loadSubscriptions}>Refresh</button></div>
            <div className="table-container"><table className="pos-table"><thead><tr><th>Administrator</th><th>Billing month</th><th>Amount</th><th>Date paid</th><th>Recorded by</th></tr></thead><tbody>{subscriptionPayments.length === 0 ? <tr><td colSpan="5" className="empty-state">No subscription payments recorded.</td></tr> : subscriptionPayments.map((payment) => <tr key={payment.id}><td><strong>{payment.admin?.fullName}</strong><br /><small>{payment.admin?.username}</small></td><td>{payment.billingMonth}/{payment.billingYear}</td><td>{formatCurrency(payment.amount)}</td><td>{formatDateTime(payment.paidAt)}</td><td>{payment.recordedBy?.fullName || payment.recordedBy?.username}</td></tr>)}</tbody></table></div>
          </div>
        </div>
      )}

      {/* TAB 2: USER MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="settings-users-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '16px' }}>
          <div className="pos-panel settings-users-list-panel">
            <div className="pos-panel-header">
              <span className="pos-panel-title">System Staff Accounts</span>
            </div>
            <div className="table-container">
              <table className="pos-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>Full Name</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.filter((u) => u.role !== 'SUPERADMIN').map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>{u.username}</td>
                      <td>{u.fullName}</td>
                      <td>
                        <span className="badge-tag">{u.role}</span>
                      </td>
                      <td>
                        <span
                          className="badge-tag"
                          style={{
                            backgroundColor: u.isActive ? 'var(--light-pink)' : 'var(--error-bg)',
                            color: u.isActive ? 'var(--dark-pink)' : 'var(--error)',
                          }}
                        >
                          {u.isActive ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleToggleUser(u)}
                          disabled={u.role === 'SUPERADMIN' && !isSuperAdmin}
                          title={u.role === 'SUPERADMIN' && !isSuperAdmin ? 'Only a superadmin can manage this account.' : ''}
                        >
                          {u.role === 'SUPERADMIN' && !isSuperAdmin ? 'Protected' : u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pos-panel settings-create-user-panel">
            <div className="pos-panel-header">
              <span className="pos-panel-title">Create New Staff User</span>
            </div>
            <form onSubmit={handleCreateUser} style={{ padding: '16px' }}>
              <div className="form-group">
                <label className="field-label">Username *</label>
                <input
                  type="text"
                  required
                  className="form-control"
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="field-label">Full Name *</label>
                <input
                  type="text"
                  required
                  className="form-control"
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="field-label">Password * (min 6 chars)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  className="form-control"
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="field-label">Role</label>
                <select
                  className="form-control"
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}
                >
                  <option value="CASHIER">Cashier (Process Sales & Transactions)</option>
                  <option value="ADMIN">Administrator (Full Access)</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '10px' }}>
                Add User
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'customers' && (
        <div className="pos-panel customer-management-panel settings-customers-panel">
          <div className="pos-panel-header customer-management-header settings-customers-header">
            <div>
              <span className="pos-panel-title">Customers & Loyalty Points</span>
              <p>View loyalty customers, print their barcode, and manage points.</p>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => loadCustomers()}>Refresh</button>
              <button className="btn btn-primary btn-sm" onClick={() => setCustomerModalOpen(true)}>Add Customer</button>
            </div>
          </div>
          <div className="customer-search-row">
            <input
              className="form-control"
              placeholder="Search by name, phone, or barcode..."
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') loadCustomers(); }}
            />
            <button className="btn btn-primary" onClick={() => loadCustomers()}>Search</button>
          </div>
          <div className="mobile-customer-list">
            {customers.length === 0 ? <div className="empty-state">No loyalty customers found.</div> : customers.map((customer) => (
              <article className="mobile-customer-card" key={`mobile-${customer.id}`}>
                <div className="mobile-customer-heading">
                  <strong>{customer.fullName || 'Unnamed customer'}</strong>
                  <span className="customer-points-badge">{customer.pointsBalance} pts</span>
                </div>
                <div className="mobile-customer-row"><span>Phone</span><strong>{customer.phone}</strong></div>
                <div className="mobile-customer-row"><span>Barcode</span><code>{customer.barcode}</code></div>
                <div className="mobile-customer-stats">
                  <span><small>Total spent</small><strong>{formatCurrency(customer.totalSpent)}</strong></span>
                  <span><small>Sales</small><strong>{customer._count?.sales || 0}</strong></span>
                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => printCustomerBarcode(customer)}>Print barcode</button>
                </div>
              </article>
            ))}
          </div>
          <div className="table-container">
            <table className="pos-table customer-table">
              <thead><tr><th>Customer</th><th>Phone</th><th>Barcode</th><th>Points</th><th>Total spent</th><th>Sales</th><th>Last activity</th></tr></thead>
              <tbody>
                {customers.length === 0 ? <tr><td colSpan="7" className="empty-state">No loyalty customers found.</td></tr> : customers.map((customer) => (
                  <tr key={customer.id}>
                    <td><strong>{customer.fullName || 'Unnamed customer'}</strong></td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{customer.phone}</td>
                    <td><div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{customer.barcode}</div><button className="btn btn-secondary btn-sm" type="button" onClick={() => printCustomerBarcode(customer)}>Print</button></td>
                    <td><span className="customer-points-badge">{customer.pointsBalance} pts</span></td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{formatCurrency(customer.totalSpent)}</td>
                    <td>{customer._count?.sales || 0}</td>
                    <td>{formatDateTime(customer.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {customerModalOpen && activeTab === 'customers' && (
        <div className="modal-overlay" onMouseDown={() => setCustomerModalOpen(false)}>
          <div className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="add-customer-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="add-customer-title">Add Customer</h2>
              <button type="button" className="modal-close-btn" onClick={() => setCustomerModalOpen(false)} aria-label="Close">×</button>
            </div>
            <form onSubmit={(event) => { handleCreateCustomer(event); setCustomerModalOpen(false); }} style={{ padding: '18px' }}>
              <div className="form-group">
                <label className="field-label">Customer name <span className="optional-label">(optional)</span></label>
                <input className="form-control" value={customerForm.fullName} onChange={(e) => setCustomerForm({ ...customerForm, fullName: e.target.value })} autoFocus />
              </div>
              <div className="form-group">
                <label className="field-label">Phone number *</label>
                <input className="form-control" type="tel" required value={customerForm.phone} onChange={(e) => setCustomerForm({ ...customerForm, phone: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '16px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setCustomerModalOpen(false)}>Cancel</button>
                <button className="btn btn-primary" type="submit">Save Customer</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'rewards' && (
        <div className="loyalty-rewards-admin settings-rewards-admin">
          <div className="pos-panel">
            <div className="pos-panel-header customer-management-header">
              <div>
                <span className="pos-panel-title">Custom Reward Catalog</span>
                <p>Create rewards independently from store products. Add an image, description, points cost, and available quantity.</p>
              </div>
            </div>
            <form className="reward-create-form settings-reward-form" onSubmit={handleCreateReward}>
              <label className="field-label">Reward name *<input className="form-control" required maxLength="120" value={rewardForm.name} onChange={(e) => setRewardForm({ ...rewardForm, name: e.target.value })} placeholder="e.g. 1 kg rice" /></label>
              <label className="field-label">Description<textarea className="form-control" rows="2" maxLength="500" value={rewardForm.description} onChange={(e) => setRewardForm({ ...rewardForm, description: e.target.value })} placeholder="Describe what the customer receives" /></label>
              <label className="field-label">Reward image<input className="form-control" type="file" accept="image/*" onChange={handleRewardImage} /></label>
              {rewardForm.imageUrl && <img className="reward-image-preview" src={rewardForm.imageUrl} alt="Reward preview" />}
              <label className="field-label">Available quantity<input className="form-control" type="number" min="0" step="1" value={rewardForm.stockQuantity} onChange={(e) => setRewardForm({ ...rewardForm, stockQuantity: e.target.value })} /></label>
              <label className="field-label legacy-reward-product-field">Product
                <select className="form-control" value={rewardForm.productId || ''} onChange={(e) => setRewardForm({ ...rewardForm, productId: e.target.value })}>
                  <option value="">Select a product</option>
                  {products.filter((product) => !rewards.some((reward) => reward.productId === product.id)).map((product) => (
                    <option key={product.id} value={product.id}>{product.name} — {formatCurrency(product.sellingPrice)}</option>
                  ))}
                </select>
              </label>
              <label className="field-label reward-points-field">Points required
                <input className="form-control" type="number" min="1" step="1" required value={rewardForm.pointsCost} onChange={(e) => setRewardForm({ ...rewardForm, pointsCost: e.target.value })} placeholder="e.g. 100" />
              </label>
              <div className="settings-reward-actions">
                <button className="btn btn-primary" type="submit">Add reward</button>
                <button className="btn btn-secondary settings-rewards-view-button" type="button" onClick={() => setRewardsModalOpen(true)}>
                  View rewards <span>{rewards.length}</span>
                </button>
              </div>
            </form>
          </div>
          {rewardsModalOpen && (
            <div className="modal-overlay settings-rewards-modal-overlay" onMouseDown={() => setRewardsModalOpen(false)}>
              <div className="settings-rewards-modal" role="dialog" aria-modal="true" aria-labelledby="rewards-list-title" onMouseDown={(event) => event.stopPropagation()}>
                <div className="settings-rewards-modal-header">
                  <div>
                    <h2 id="rewards-list-title">Configured rewards</h2>
                    <p>{rewards.length ? `${rewards.length} reward${rewards.length === 1 ? '' : 's'} in the catalog` : 'No rewards configured yet.'}</p>
                  </div>
                  <button type="button" className="modal-close-btn" onClick={() => setRewardsModalOpen(false)} aria-label="Close rewards">×</button>
                </div>
                <div className="table-container settings-rewards-modal-table">
                  <table className="pos-table">
                    <thead><tr><th>Reward</th><th>Points</th><th>Quantity</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {rewards.length === 0 ? <tr><td colSpan="5" className="empty-state">No rewards configured yet.</td></tr> : rewards.map((reward) => (
                        <tr key={reward.id}>
                          <td>{reward.imageUrl && <img className="reward-table-image" src={reward.imageUrl} alt="" />}<strong>{reward.name || reward.product?.name || 'Untitled reward'}</strong>{reward.description && <><br /><small>{reward.description}</small></>}</td>
                          <td><span className="customer-points-badge">{reward.pointsCost} pts</span></td>
                          <td>{Number(reward.stockQuantity ?? reward.product?.stockQuantity ?? 0).toLocaleString()}</td>
                          <td>{reward.isActive ? 'Active' : 'Disabled'}</td>
                          <td>
                            <button className="btn btn-secondary btn-sm" onClick={() => handleToggleReward(reward)}>{reward.isActive ? 'Disable' : 'Enable'}</button>{' '}
                            <button className="btn btn-danger btn-sm" onClick={() => handleDeleteReward(reward)}>Remove</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AUDIT LOGS */}
      {activeTab === 'devices' && (
        <div className="pos-panel settings-devices-panel">
          <div className="pos-panel-header settings-devices-header">
            <div>
              <span className="pos-panel-title">Cashier Device Authorization</span>
              <p style={{ margin: '4px 0 0', color: 'var(--secondary-text)', fontSize: '12px' }}>Only authorized devices can be used for cashier login. Unknown devices appear here after a login attempt.</p>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={loadDevices}>Refresh</button>
          </div>
          <div className="mobile-device-list">
            {devices.length === 0 ? <div className="empty-state">No devices have requested access yet.</div> : devices.map((device) => (
              <article className="mobile-device-card" key={`mobile-${device.id}`}>
                <div className="mobile-device-card-heading">
                  <strong>{device.name}</strong>
                  <span className={`device-status ${device.isAuthorized ? 'is-authorized' : 'is-pending'}`}>{device.isAuthorized ? 'Authorized' : 'Pending'}</span>
                </div>
                <div className="mobile-device-field"><span>Device ID</span><code>{device.deviceKey}</code></div>
                <div className="mobile-device-field"><span>Last seen</span><strong>{device.lastSeenAt ? formatDateTime(device.lastSeenAt) : 'Never'}</strong></div>
                <div className="mobile-device-actions">
                  <button className={`btn btn-sm ${device.isAuthorized ? 'btn-secondary' : 'btn-primary'}`} onClick={() => updateDevice(device, { isAuthorized: !device.isAuthorized })}>{device.isAuthorized ? 'Revoke' : 'Authorize'}</button>
                  {!device.isAuthorized && <button className="btn btn-danger btn-sm" onClick={() => rejectDevice(device)}>Reject</button>}
                </div>
              </article>
            ))}
          </div>
          <div className="table-container">
            <table className="pos-table">
              <thead><tr><th>Device name</th><th>Device ID</th><th>Last seen</th><th>Status</th><th style={{ textAlign: 'center' }}>Action</th></tr></thead>
              <tbody>{devices.length === 0 ? <tr><td colSpan="5" className="empty-state">No devices have requested access yet.</td></tr> : devices.map((device) => (
                <tr key={device.id}>
                  <td><strong>{device.name}</strong></td>
                  <td style={{ maxWidth: '280px', wordBreak: 'break-all', fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{device.deviceKey}</td>
                  <td>{device.lastSeenAt ? formatDateTime(device.lastSeenAt) : 'Never'}</td>
                  <td><span className="badge-tag" style={{ backgroundColor: device.isAuthorized ? 'var(--light-pink)' : 'var(--warning-bg)', color: device.isAuthorized ? 'var(--dark-pink)' : 'var(--warning)' }}>{device.isAuthorized ? 'Authorized' : 'Pending'}</span></td>
                  <td style={{ textAlign: 'center' }}>
                    <div style={{ display: 'inline-flex', gap: '8px' }}>
                      <button className={`btn btn-sm ${device.isAuthorized ? 'btn-secondary' : 'btn-primary'}`} onClick={() => updateDevice(device, { isAuthorized: !device.isAuthorized })}>{device.isAuthorized ? 'Revoke' : 'Authorize'}</button>
                      {!device.isAuthorized && <button className="btn btn-danger btn-sm" onClick={() => rejectDevice(device)}>Reject</button>}
                    </div>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      {deviceToReject && activeTab === 'devices' && (
        <div className="modal-overlay" onMouseDown={() => setDeviceToReject(null)}>
          <div className="modal-dialog device-reject-dialog" role="dialog" aria-modal="true" aria-labelledby="reject-device-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title" id="reject-device-title">Reject device access?</h2>
              <button type="button" className="modal-close-btn" onClick={() => setDeviceToReject(null)} aria-label="Close">×</button>
            </div>
            <div className="modal-body">
              <div className="device-reject-icon" aria-hidden="true">!</div>
              <p>Reject the access request from <strong>{deviceToReject.name}</strong>?</p>
              <small>This device will be removed from the pending list. It can request access again later.</small>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setDeviceToReject(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" onClick={confirmRejectDevice}>Reject access</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
