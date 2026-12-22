extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{
        storage::Persistent as _, Address as _, IssuerFlags, Ledger, MockAuth, MockAuthInvoke,
    },
    token::{StellarAssetClient, TokenClient},
    IntoVal, String,
};

const START: u64 = 1_000;
const DEADLINE: u64 = 2_000;

struct Fixture {
    env: Env,
    client: CampaignContractClient<'static>,
    token: TokenClient<'static>,
    organiser: Address,
    payee: Address,
}

impl Fixture {
    fn new() -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(START);
        let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        // Like Circle's USDC: the issuer can freeze an account.
        sac.issuer().set_flag(IssuerFlags::RevocableFlag);
        let client = CampaignContractClient::new(&env, &env.register(CampaignContract, ()));
        let token = TokenClient::new(&env, &sac.address());
        let (organiser, payee) = (Address::generate(&env), Address::generate(&env));
        let f = Self {
            env,
            client,
            token,
            organiser,
            payee,
        };
        f.mint(&f.organiser, 1_000_000);
        f
    }
    fn mint(&self, to: &Address, amount: i128) {
        StellarAssetClient::new(&self.env, &self.token.address).mint(to, &amount);
    }
    fn backer(&self, amount: i128) -> Address {
        let a = Address::generate(&self.env);
        self.mint(&a, amount);
        a
    }
    /// Target 1,000; the first 500 pledged earn 10%.
    fn open(&self) -> u32 {
        self.client.create(
            &self.organiser,
            &self.payee,
            &self.token.address,
            &self.s("New roof for the hall"),
            &1_000,
            &DEADLINE,
            &500,
            &1_000,
        )
    }
    fn s(&self, text: &str) -> String {
        String::from_str(&self.env, text)
    }
    /// Pledges with a name and no minimum bonus. Returns the pledge's place in line.
    fn pledge(&self, id: u32, backer: &Address, amount: i128) -> u32 {
        self.client.pledge(&id, backer, &self.s("Ada"), &amount, &0)
    }
    fn held(&self) -> i128 {
        self.token.balance(&self.client.address)
    }
}

#[test]
fn missed_target_pays_early_backers_more_than_they_put_in() {
    let f = Fixture::new();
    let id = f.open();
    assert_eq!(f.held(), 50);
    let (early, late) = (f.backer(400), f.backer(300));
    assert_eq!(f.pledge(id, &early, 400), 0);
    assert_eq!(f.pledge(id, &late, 300), 1);
    // 100 of these 300 still fall inside the early 500.
    assert_eq!(
        f.client.pledges(&id, &0, &10).get(1),
        Some(Pledge {
            backer: late.clone(),
            name: f.s("Ada"),
            amount: 300,
            bonus: 10,
            refunded: false,
        })
    );

    f.env.ledger().set_timestamp(DEADLINE);
    assert_eq!(f.client.refund(&id, &0), 440);
    assert_eq!(f.client.refund(&id, &1), 310);
    assert_eq!(f.client.reclaim(&id), 0);
    assert_eq!(f.token.balance(&early), 440);
    assert_eq!(f.held(), 0);
}

#[test]
fn met_target_pays_the_payee_and_returns_the_bonus() {
    let f = Fixture::new();
    let id = f.open();
    let b = f.backer(1_000);
    f.pledge(id, &b, 1_000);
    f.client.payout(&id);
    assert_eq!(f.token.balance(&f.payee), 1_000);
    assert_eq!(f.token.balance(&f.organiser), 1_000_000);
    assert_eq!(f.held(), 0);
    assert_eq!(f.client.try_payout(&id), Err(Ok(Error::AlreadySettled)));
    f.env.ledger().set_timestamp(DEADLINE);
    assert_eq!(f.client.try_refund(&id, &0), Err(Ok(Error::NotFailed)));
    assert_eq!(f.client.try_reclaim(&id), Err(Ok(Error::NotFailed)));
}

#[test]
fn unearned_bonus_goes_home_once() {
    let f = Fixture::new();
    let id = f.open();
    let b = f.backer(100);
    f.pledge(id, &b, 100);
    f.env.ledger().set_timestamp(DEADLINE);
    assert_eq!(f.client.reclaim(&id), 40);
    assert_eq!(f.client.try_reclaim(&id), Err(Ok(Error::AlreadySettled)));
    // Reclaiming first must not touch what the backer is owed.
    assert_eq!(f.client.refund(&id, &0), 110);
    assert_eq!(
        f.client.try_refund(&id, &0),
        Err(Ok(Error::NothingToRefund))
    );
    assert_eq!(f.held(), 0);
}

#[test]
fn deadline_is_exact() {
    let f = Fixture::new();
    let id = f.open();
    let b = f.backer(200);
    f.env.ledger().set_timestamp(DEADLINE - 1);
    f.pledge(id, &b, 100);
    assert_eq!(f.client.try_refund(&id, &0), Err(Ok(Error::NotFailed)));
    f.env.ledger().set_timestamp(DEADLINE);
    assert_eq!(
        f.client.try_pledge(&id, &b, &f.s(""), &100, &0),
        Err(Ok(Error::Closed))
    );
    assert_eq!(f.client.refund(&id, &0), 110);
}

#[test]
fn bad_input_is_refused() {
    let f = Fixture::new();
    let id = f.open();
    let b = f.backer(5_000);
    assert_eq!(
        f.client.try_pledge(&id, &b, &f.s(""), &0, &0),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        f.client.try_pledge(&id, &b, &f.s(""), &-1, &0),
        Err(Ok(Error::InvalidAmount))
    );
    assert_eq!(
        f.client.try_pledge(&id, &b, &f.s(""), &1_001, &0),
        Err(Ok(Error::ExceedsTarget))
    );
    assert_eq!(
        f.client.try_pledge(&9, &b, &f.s(""), &1, &0),
        Err(Ok(Error::NotFound))
    );
    assert_eq!(f.client.try_payout(&id), Err(Ok(Error::TargetNotMet)));
    let mk = |target: i128, deadline: u64, cap: i128, bps: u32| {
        f.client.try_create(
            &f.organiser,
            &f.payee,
            &f.token.address,
            &f.s("t"),
            &target,
            &deadline,
            &cap,
            &bps,
        )
    };
    for (t, d, c, b) in [
        (0, DEADLINE, 1, 100),
        (MAX_AMOUNT + 1, DEADLINE, 1, 100),
        (1_000, START, 500, 100),
        (1_000, START + MAX_DURATION + 1, 500, 100),
        (1_000, DEADLINE, 1_001, 100),
        (1_000, DEADLINE, 0, 100),
        (1_000, DEADLINE, 500, 0),
        (1_000, DEADLINE, 500, 10_001),
        (10, DEADLINE, 1, 100), // bonus rounds to nothing
    ] {
        assert_eq!(mk(t, d, c, b), Err(Ok(Error::InvalidTerms)));
    }
}

#[test]
fn only_the_owner_of_the_money_can_commit_it() {
    let f = Fixture::new();
    let id = f.open();
    let (b, stranger) = (f.backer(100), Address::generate(&f.env));
    f.env.set_auths(&[]);
    assert!(f.client.try_pledge(&id, &b, &f.s(""), &100, &0).is_err());
    assert!(f
        .client
        .mock_auths(&[MockAuth {
            address: &stranger,
            invoke: &MockAuthInvoke {
                contract: &f.client.address,
                fn_name: "pledge",
                args: (id, b.clone(), f.s(""), 100i128, 0i128).into_val(&f.env),
                sub_invokes: &[],
            },
        }])
        .try_pledge(&id, &b, &f.s(""), &100, &0)
        .is_err());
    assert!(f
        .client
        .try_create(
            &f.organiser,
            &f.payee,
            &f.token.address,
            &f.s("t"),
            &1_000,
            &DEADLINE,
            &500,
            &1_000
        )
        .is_err());
    assert_eq!(f.held(), 50);
}

/// Random campaigns sharing one contract: every backer is made whole, and nothing is
/// left behind or borrowed from another campaign.
#[test]
fn contract_is_always_solvent() {
    let mut seed: u64 = 0x5eed;
    let mut next = move |n: i128| {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        (seed % n as u64) as i128
    };
    let (mut met, mut missed) = (0, 0);
    for _ in 0..60 {
        let f = Fixture::new();
        let mut runs = std::vec::Vec::new();
        for _ in 0..3 {
            let target = 1_000 + next(9_000);
            let cap = 100 + next(target - 99);
            let bps = (100 + next(9_901)) as u32;
            let id = f.client.create(
                &f.organiser,
                &f.payee,
                &f.token.address,
                &f.s("t"),
                &target,
                &DEADLINE,
                &cap,
                &bps,
            );
            let mut backers = std::vec::Vec::new();
            for _ in 0..6 {
                let left = target - f.client.campaign(&id).pledged;
                if left == 0 {
                    break;
                }
                let amount = if next(6) == 0 {
                    left
                } else {
                    1 + next(left.min(target / 5))
                };
                let b = f.backer(amount);
                let n = f.pledge(id, &b, amount);
                backers.push((n, b, amount));
            }
            runs.push((id, target, backers));
        }
        f.env.ledger().set_timestamp(DEADLINE);
        for (id, target, backers) in &runs {
            if f.client.campaign(id).pledged == *target {
                met += 1;
                f.client.payout(id);
            } else {
                missed += 1;
                let reclaim_first = next(2) == 0;
                if reclaim_first {
                    f.client.reclaim(id);
                }
                if next(2) == 0 {
                    f.client.refund_many(id, &0, &10);
                } else {
                    for (n, _, _) in backers {
                        f.client.refund(id, n);
                    }
                }
                for (_, b, amount) in backers {
                    assert!(f.token.balance(b) >= *amount);
                }
                if !reclaim_first {
                    f.client.reclaim(id);
                }
            }
        }
        assert_eq!(f.held(), 0);
    }
    assert!(met > 10 && missed > 10, "met {met}, missed {missed}");
}

#[test]
fn a_backer_never_gets_less_bonus_than_they_were_shown() {
    let f = Fixture::new();
    let id = f.open();
    let (slow, quick) = (f.backer(100), f.backer(450));
    // `slow` is shown a bonus of 10, but `quick` lands first and leaves 50 early units.
    f.pledge(id, &quick, 450);
    assert_eq!(
        f.client.try_pledge(&id, &slow, &f.s(""), &100, &10),
        Err(Ok(Error::BonusTaken))
    );
    assert_eq!(f.token.balance(&slow), 100);
    assert_eq!(f.client.pledge(&id, &slow, &f.s(""), &100, &5), 1);
}

#[test]
fn one_blocked_backer_does_not_hold_up_the_rest() {
    let f = Fixture::new();
    let id = f.open();
    let sac = StellarAssetClient::new(&f.env, &f.token.address);
    let backers = [f.backer(100), f.backer(100), f.backer(100)];
    for b in &backers {
        f.pledge(id, b, 100);
    }
    sac.set_authorized(&backers[1], &false);
    f.env.ledger().set_timestamp(DEADLINE);
    assert_eq!(f.client.refund_many(&id, &0, &10), 2);
    assert_eq!(f.token.balance(&backers[0]), 110);
    assert_eq!(f.token.balance(&backers[2]), 110);
    // Still owed, still there, and payable once the block is lifted.
    assert!(!f.client.pledges(&id, &1, &1).get_unchecked(0).refunded);
    sac.set_authorized(&backers[1], &true);
    assert_eq!(f.client.refund_many(&id, &0, &10), 1);
    assert_eq!(f.token.balance(&backers[1]), 110);
    assert_eq!(f.client.refund_many(&id, &0, &10), 0);
}

#[test]
fn text_is_kept_and_bounded() {
    let f = Fixture::new();
    let id = f.open();
    assert_eq!(f.client.campaign(&id).title, f.s("New roof for the hall"));
    let b = f.backer(100);
    let long = f.s(&"x".repeat(MAX_NAME as usize + 1));
    assert_eq!(
        f.client.try_pledge(&id, &b, &long, &100, &0),
        Err(Ok(Error::InvalidText))
    );
    for title in ["", &"x".repeat(MAX_TITLE as usize + 1)] {
        assert_eq!(
            f.client.try_create(
                &f.organiser,
                &f.payee,
                &f.token.address,
                &f.s(title),
                &1_000,
                &DEADLINE,
                &500,
                &1_000,
            ),
            Err(Ok(Error::InvalidText))
        );
    }
}

/// Nobody touches the campaign for months, so the network archives it. The money is still
/// there: the next refund brings the entries back.
#[test]
fn a_very_late_refund_still_pays() {
    let f = Fixture::new();
    let id = f.open();
    let b = f.backer(100);
    f.pledge(id, &b, 100);
    let live_for = f.env.as_contract(&f.client.address, || {
        f.env.storage().persistent().get_ttl(&Key::Pledge(id, 0))
    });
    f.env.ledger().with_mut(|l| {
        l.timestamp = DEADLINE + 400 * 24 * 60 * 60;
        l.sequence_number += live_for + 1;
    });
    assert_eq!(f.client.refund_many(&id, &0, &10), 1);
    assert_eq!(f.token.balance(&b), 110);
}
