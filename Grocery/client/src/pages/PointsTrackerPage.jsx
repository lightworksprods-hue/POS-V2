import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import AnimatedNumber from '../components/AnimatedNumber';

function normalizePhone(value) {
  return String(value || '').replace(/[^\d+]/g, '');
}

export default function PointsTrackerPage() {
  const [phone, setPhone] = useState('');
  const [result, setResult] = useState(null);
  const [rewards, setRewards] = useState([]);
  const [showRewards, setShowRewards] = useState(false);
  const [hasChecked, setHasChecked] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [attemptCount, setAttemptCount] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (cooldownSeconds > 0) return;
    const normalizedPhone = normalizePhone(phone);
    setResult(null);
    setHasChecked(false);
    setErrorMessage('');

    if (normalizedPhone.replace(/\D/g, '').length < 7) {
      setErrorMessage('Please enter a valid phone number with at least 7 digits.');
      return;
    }

    const currentAttempt = attemptCount + 1;
    setAttemptCount(currentAttempt);
    setIsLoading(true);
    try {
      const response = await api.lookupCustomerPoints(normalizedPhone);
      setResult(response.data);
      setRewards(response.rewards || []);
      setShowRewards(false);
      setHasChecked(true);
    } catch (error) {
      if (error.code === 'POINTS_RATE_LIMITED') {
        setCooldownSeconds(Number(error.data?.retryAfter || 10));
        setAttemptCount(0);
      } else {
        setErrorMessage(error.message || 'Unable to check points right now.');
      }
    } finally {
      setIsLoading(false);
      if (currentAttempt >= 2) {
        setCooldownSeconds(10);
        setAttemptCount(0);
      }
    }
  };

  return (
    <main className="points-tracker-page">
      <section className="points-tracker-card" aria-labelledby="points-tracker-title">
        <div className="points-tracker-brand">JAT POS</div>
        <h1 id="points-tracker-title">Check your points</h1>
        <p className="points-tracker-intro">
          Enter the phone number you used at checkout to view your loyalty points balance.
        </p>

        <form onSubmit={handleSubmit} className="points-tracker-form">
          <label htmlFor="points-phone">Phone number</label>
          <input
            id="points-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={11}
            placeholder="e.g. 09171234567"
            value={phone}
            onChange={(event) => setPhone(event.target.value.replace(/\D/g, '').slice(0, 11))}
          />
          <button className="btn btn-primary points-tracker-button" type="submit" disabled={isLoading || cooldownSeconds > 0}>
            {isLoading ? 'Checking...' : cooldownSeconds > 0 ? `Try again in ${cooldownSeconds}s` : 'Check points'}
          </button>
        </form>

        {errorMessage && <p className="points-tracker-message is-error" role="alert">{errorMessage}</p>}

        {result && (
          <div className="points-tracker-result" role="status">
            <span className="points-tracker-result-label">Available points</span>
            <AnimatedNumber as="strong" value={result.pointsBalance || 0} pageKey="points" integer />
            <span className="points-tracker-result-caption">loyalty points</span>
            {result.updatedAt && (
              <small>Last updated {new Date(result.updatedAt).toLocaleDateString()}</small>
            )}
          </div>
        )}

        {hasChecked && rewards.length > 0 && (
          <div className="points-tracker-rewards">
            <button type="button" className="btn btn-secondary points-tracker-rewards-toggle" onClick={() => setShowRewards((visible) => !visible)}>
              {showRewards ? 'Hide available rewards' : 'Show available rewards'}
            </button>
            {showRewards && (
              <div className="points-tracker-rewards-list">
                <h2>Available rewards</h2>
                {rewards.map((reward) => (
                  <div className="points-tracker-reward" key={reward.id}>
                    <div>
                      {reward.imageUrl && <img className="points-tracker-reward-image" src={reward.imageUrl} alt="" />}
                      <div className="points-tracker-reward-name">{reward.name || reward.product?.name || 'Reward'}</div>
                      <div className="points-tracker-reward-meta">{Number(reward.stockQuantity ?? reward.product?.stockQuantity ?? 0) > 0 ? 'Available' : 'Currently unavailable'}</div>
                    </div>
                    <span className="customer-points-badge">{reward.pointsCost} pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {hasChecked && result === null && !errorMessage && !isLoading && (
          <p className="points-tracker-message">This number does not have a loyalty card yet.</p>
        )}

        <p className="points-tracker-help">Points are added after each completed purchase.</p>
      </section>
    </main>
  );
}
