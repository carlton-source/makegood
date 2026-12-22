#![no_std]
//! Group fundraising with a refund bonus.
//!
//! The organiser locks a bonus before anyone pledges. If the target is met, the payee
//! receives it and the bonus goes back to the organiser. If the deadline passes first,
//! every backer gets a full refund, and the earliest pledges also earn the bonus.
//!
//! Entries keep the network's minimum lifetime and are not extended here: extending is
//! priced by network state size (150 days cost 65,998 XLM per campaign on testnet on
//! 2026-12-22). An archived entry is restored by the next transaction that uses it, so a
//! late refund costs a fee, never the money.
//!
//! There is no admin and no upgrade function: nobody can change a campaign's terms.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, token, Address, Env,
    String, Vec,
};

const BPS: i128 = 10_000;
/// Bounds every amount so that `amount * bonus_bps` cannot overflow.
const MAX_AMOUNT: i128 = i64::MAX as i128;
/// Text limits, in bytes. Text is public and permanent, so it is kept short.
const MAX_TITLE: u32 = 80;
const MAX_NAME: u32 = 24;
const MAX_DURATION: u64 = 90 * 24 * 60 * 60;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    /// There is no campaign with this number.
    NotFound = 1,
    /// These campaign terms aren't allowed.
    InvalidTerms = 2,
    /// The amount must be more than zero.
    InvalidAmount = 3,
    /// This campaign is no longer taking pledges.
    Closed = 4,
    /// That is more than the campaign still needs.
    ExceedsTarget = 5,
    /// The target hasn't been met.
    TargetNotMet = 6,
    /// Refunds open only if the deadline passes with the target unmet.
    NotFailed = 7,
    /// This has already been settled.
    AlreadySettled = 8,
    /// There is nothing left to refund here.
    NothingToRefund = 9,
    /// Someone pledged first, so the bonus shown is no longer available.
    BonusTaken = 10,
    /// The title or name is missing or too long.
    InvalidText = 11,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Campaign {
    pub organiser: Address,
    pub payee: Address,
    pub token: Address,
    pub title: String,
    pub target: i128,
    /// Unix seconds. Pledges are accepted strictly before this time.
    pub deadline: u64,
    /// The first `early_cap` units pledged earn the bonus if the campaign fails.
    pub early_cap: i128,
    pub bonus_bps: u32,
    pub pledged: i128,
    /// Number of pledges. Pledges are numbered from 0 in the order they arrived.
    pub pledges: u32,
    /// Paid out on success, or unearned bonus returned on failure.
    pub settled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pledge {
    pub backer: Address,
    pub name: String,
    pub amount: i128,
    /// Bonus owed on top of `amount` if the campaign fails.
    pub bonus: i128,
    pub refunded: bool,
}

#[contracttype]
enum Key {
    Count,
    Campaign(u32),
    Pledge(u32, u32),
}

#[contractevent]
pub struct Created {
    #[topic]
    pub id: u32,
    pub organiser: Address,
    pub target: i128,
    pub bonus: i128,
}

#[contractevent]
pub struct Pledged {
    #[topic]
    pub id: u32,
    #[topic]
    pub backer: Address,
    pub n: u32,
    pub amount: i128,
    pub bonus: i128,
    pub total: i128,
}

#[contractevent]
pub struct PaidOut {
    #[topic]
    pub id: u32,
    pub payee: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub id: u32,
    #[topic]
    pub backer: Address,
    pub n: u32,
    pub amount: i128,
    pub bonus: i128,
}

#[contractevent]
pub struct BonusReturned {
    #[topic]
    pub id: u32,
    pub amount: i128,
}

/// Total bonus earned once `pledged` units are in. Rounds down. Each pledge earns the
/// difference this makes, so individual bonuses always sum to exactly this value.
fn bonus_at(pledged: i128, early_cap: i128, bonus_bps: u32) -> i128 {
    pledged.min(early_cap) * bonus_bps as i128 / BPS
}

fn load(env: &Env, id: u32) -> Result<Campaign, Error> {
    env.storage()
        .persistent()
        .get(&Key::Campaign(id))
        .ok_or(Error::NotFound)
}

#[contract]
pub struct CampaignContract;

#[contractimpl]
impl CampaignContract {
    /// Opens a campaign and locks its whole bonus. Returns the campaign id.
    #[allow(clippy::too_many_arguments)]
    pub fn create(
        env: Env,
        organiser: Address,
        payee: Address,
        token: Address,
        title: String,
        target: i128,
        deadline: u64,
        early_cap: i128,
        bonus_bps: u32,
    ) -> Result<u32, Error> {
        organiser.require_auth();
        if title.is_empty() || title.len() > MAX_TITLE {
            return Err(Error::InvalidText);
        }
        let now = env.ledger().timestamp();
        let this = env.current_contract_address();
        let bonus_ok = bonus_bps > 0 && bonus_bps as i128 <= BPS;
        if target <= 0
            || target > MAX_AMOUNT
            || early_cap <= 0
            || early_cap > target
            || !bonus_ok
            || deadline <= now
            || deadline - now > MAX_DURATION
            || payee == this
            || organiser == this
        {
            return Err(Error::InvalidTerms);
        }
        let bonus = bonus_at(target, early_cap, bonus_bps);
        if bonus == 0 {
            return Err(Error::InvalidTerms);
        }

        let id: u32 = env.storage().instance().get(&Key::Count).unwrap_or(0);
        env.storage().instance().set(&Key::Count, &(id + 1));
        let campaign = Campaign {
            organiser: organiser.clone(),
            payee,
            token: token.clone(),
            title,
            target,
            deadline,
            early_cap,
            bonus_bps,
            pledged: 0,
            pledges: 0,
            settled: false,
        };
        env.storage()
            .persistent()
            .set(&Key::Campaign(id), &campaign);
        token::Client::new(&env, &token).transfer(&organiser, &this, &bonus);
        Created {
            id,
            organiser,
            target,
            bonus,
        }
        .publish(&env);
        Ok(id)
    }

    /// Adds `amount` to a campaign and returns the pledge's place in line. Pledges can't
    /// exceed what is left to raise. Fails if the bonus would be under `min_bonus`, so a
    /// backer never gets less than they were shown when others pledge first.
    pub fn pledge(
        env: Env,
        id: u32,
        backer: Address,
        name: String,
        amount: i128,
        min_bonus: i128,
    ) -> Result<u32, Error> {
        backer.require_auth();
        let mut c = load(&env, id)?;
        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if name.len() > MAX_NAME {
            return Err(Error::InvalidText);
        }
        if c.settled || env.ledger().timestamp() >= c.deadline {
            return Err(Error::Closed);
        }
        if amount > c.target - c.pledged {
            return Err(Error::ExceedsTarget);
        }

        let before = bonus_at(c.pledged, c.early_cap, c.bonus_bps);
        c.pledged += amount;
        let bonus = bonus_at(c.pledged, c.early_cap, c.bonus_bps) - before;
        if bonus < min_bonus {
            return Err(Error::BonusTaken);
        }

        let n = c.pledges;
        c.pledges += 1;
        env.storage().persistent().set(
            &Key::Pledge(id, n),
            &Pledge {
                backer: backer.clone(),
                name,
                amount,
                bonus,
                refunded: false,
            },
        );
        env.storage().persistent().set(&Key::Campaign(id), &c);

        token::Client::new(&env, &c.token).transfer(
            &backer,
            env.current_contract_address(),
            &amount,
        );
        Pledged {
            id,
            backer,
            n,
            amount,
            bonus,
            total: c.pledged,
        }
        .publish(&env);
        Ok(n)
    }

    /// Target met: pays the payee and returns the bonus. Anyone may call it.
    pub fn payout(env: Env, id: u32) -> Result<(), Error> {
        let mut c = load(&env, id)?;
        if c.settled {
            return Err(Error::AlreadySettled);
        }
        if c.pledged < c.target {
            return Err(Error::TargetNotMet);
        }
        c.settled = true;
        env.storage().persistent().set(&Key::Campaign(id), &c);

        let this = env.current_contract_address();
        let bonus = bonus_at(c.target, c.early_cap, c.bonus_bps);
        let token = token::Client::new(&env, &c.token);
        token.transfer(&this, &c.payee, &c.target);
        token.transfer(&this, &c.organiser, &bonus);
        PaidOut {
            id,
            payee: c.payee,
            amount: c.target,
        }
        .publish(&env);
        BonusReturned { id, amount: bonus }.publish(&env);
        Ok(())
    }

    /// Target missed: returns pledge `n` plus its bonus. Anyone may call it; the money
    /// only ever goes to the backer.
    pub fn refund(env: Env, id: u32, n: u32) -> Result<i128, Error> {
        let c = load(&env, id)?;
        if !failed(&env, &c) {
            return Err(Error::NotFailed);
        }
        let p = load_pledge(&env, id, n)
            .filter(|p| !p.refunded)
            .ok_or(Error::NothingToRefund)?;
        let total = p.amount + p.bonus;
        mark_refunded(&env, id, n, &p);
        token::Client::new(&env, &c.token).transfer(
            &env.current_contract_address(),
            &p.backer,
            &total,
        );
        Ok(total)
    }

    /// Target missed: refunds up to `limit` pledges starting at `from`, and returns how
    /// many were paid. A backer whose account can't receive the token is skipped and
    /// stays owed, so one blocked account can't hold up the rest.
    pub fn refund_many(env: Env, id: u32, from: u32, limit: u32) -> Result<u32, Error> {
        let c = load(&env, id)?;
        if !failed(&env, &c) {
            return Err(Error::NotFailed);
        }
        let this = env.current_contract_address();
        let token = token::Client::new(&env, &c.token);
        let mut paid = 0;
        for n in from..from.saturating_add(limit).min(c.pledges) {
            let Some(p) = load_pledge(&env, id, n).filter(|p| !p.refunded) else {
                continue;
            };
            let sent = token.try_transfer(&this, &p.backer, &(p.amount + p.bonus));
            if matches!(sent, Ok(Ok(()))) {
                mark_refunded(&env, id, n, &p);
                paid += 1;
            }
        }
        Ok(paid)
    }

    /// Target missed: returns the part of the bonus nobody earned to the organiser.
    pub fn reclaim(env: Env, id: u32) -> Result<i128, Error> {
        let mut c = load(&env, id)?;
        if !failed(&env, &c) {
            return Err(Error::NotFailed);
        }
        if c.settled {
            return Err(Error::AlreadySettled);
        }
        c.settled = true;
        env.storage().persistent().set(&Key::Campaign(id), &c);

        let unearned = bonus_at(c.target, c.early_cap, c.bonus_bps)
            - bonus_at(c.pledged, c.early_cap, c.bonus_bps);
        if unearned > 0 {
            token::Client::new(&env, &c.token).transfer(
                &env.current_contract_address(),
                &c.organiser,
                &unearned,
            );
        }
        BonusReturned {
            id,
            amount: unearned,
        }
        .publish(&env);
        Ok(unearned)
    }

    pub fn campaign(env: Env, id: u32) -> Result<Campaign, Error> {
        load(&env, id)
    }

    /// Up to `limit` pledges in the order they arrived, starting at `from`.
    pub fn pledges(env: Env, id: u32, from: u32, limit: u32) -> Result<Vec<Pledge>, Error> {
        let c = load(&env, id)?;
        let mut out = Vec::new(&env);
        for n in from..from.saturating_add(limit).min(c.pledges) {
            if let Some(p) = load_pledge(&env, id, n) {
                out.push_back(p);
            }
        }
        Ok(out)
    }

    pub fn count(env: Env) -> u32 {
        env.storage().instance().get(&Key::Count).unwrap_or(0)
    }
}

fn load_pledge(env: &Env, id: u32, n: u32) -> Option<Pledge> {
    env.storage().persistent().get(&Key::Pledge(id, n))
}

/// Records and announces a refund. The entry stays, so the full history remains readable.
fn mark_refunded(env: &Env, id: u32, n: u32, p: &Pledge) {
    let mut done = p.clone();
    done.refunded = true;
    env.storage().persistent().set(&Key::Pledge(id, n), &done);
    Refunded {
        id,
        backer: p.backer.clone(),
        n,
        amount: p.amount,
        bonus: p.bonus,
    }
    .publish(env);
}

fn failed(env: &Env, c: &Campaign) -> bool {
    c.pledged < c.target && env.ledger().timestamp() >= c.deadline
}

#[cfg(test)]
mod test;
