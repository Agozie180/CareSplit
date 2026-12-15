#![no_std]
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, BytesN, Env, String, Vec,
};

#[contractevent(topics = ["plan"])]
pub struct PlanEvent {
    #[topic]
    pub id: u64,
    pub transition: String,
    pub index: u32,
}
#[contractevent(topics = ["paid"])]
pub struct PaidEvent {
    #[topic]
    pub id: u64,
    #[topic]
    pub index: u32,
    pub contributor: Address,
    pub amount: i128,
}
#[contractevent(topics = ["refund"])]
pub struct RefundEvent {
    #[topic]
    pub id: u64,
    pub contributor: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum State {
    PendingClinic,
    Active,
    Completed,
    Cancelled,
    Expired,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Stage {
    Upcoming,
    Funding,
    Funded,
    Released,
    Refundable,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Instalment {
    pub amount: i128,
    pub due: u64,
    pub label: String,
    pub funded: i128,
    pub clinic_ok: bool,
    pub organiser_ok: bool,
    pub released: bool,
}
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Plan {
    pub organiser: Address,
    pub clinic: Address,
    pub total: i128,
    pub schedule: Vec<Instalment>,
    pub invoice_hash: BytesN<32>,
    pub expiry: u64,
    pub state: State,
    pub current: u32,
    pub refunded: i128,
    pub paused: bool,
    pub responded: bool,
    pub topup: Vec<Instalment>,
    pub topup_used: bool,
}
#[contracttype]
#[derive(Clone)]
enum Key {
    Token,
    Next,
    Plan(u64),
    Paid(u64, u32, Address),
    Claimed(u64, Address),
}
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Invalid = 1,
    NotFound = 2,
    WrongActor = 3,
    WrongState = 4,
    NotAccepted = 5,
    Overpay = 6,
    NotCurrent = 7,
    Unfunded = 8,
    MissingApproval = 9,
    Paused = 10,
    NothingToRefund = 11,
    TooEarly = 12,
    TopupUsed = 13,
    Overflow = 14,
    Deadline = 15,
    NoResponse = 16,
}
fn fail(e: &Env, error: Error) -> ! {
    panic_with_error!(e, error)
}
fn add(e: &Env, a: i128, b: i128) -> i128 {
    a.checked_add(b).unwrap_or_else(|| fail(e, Error::Overflow))
}
fn keep(e: &Env, key: &Key) {
    let ttl = e.storage().max_ttl().saturating_sub(1);
    e.storage().persistent().extend_ttl(key, ttl / 2, ttl);
    e.storage().instance().extend_ttl(ttl / 2, ttl);
}
fn load(e: &Env, id: u64) -> Plan {
    let k = Key::Plan(id);
    let p = e
        .storage()
        .persistent()
        .get(&k)
        .unwrap_or_else(|| fail(e, Error::NotFound));
    keep(e, &k);
    p
}
fn save(e: &Env, id: u64, p: &Plan) {
    let k = Key::Plan(id);
    e.storage().persistent().set(&k, p);
    keep(e, &k);
}
fn actor(e: &Env, given: &Address, expected: &Address) {
    if given != expected {
        fail(e, Error::WrongActor)
    }
    given.require_auth();
}
fn active(e: &Env, p: &Plan) {
    if p.state == State::PendingClinic {
        fail(e, Error::NotAccepted)
    }
    if p.state != State::Active {
        fail(e, Error::WrongState)
    }
    if e.ledger().timestamp() >= p.expiry {
        fail(e, Error::Deadline)
    }
}
fn event(e: &Env, id: u64, what: &str, index: u32) {
    PlanEvent {
        id,
        transition: String::from_str(e, what),
        index,
    }
    .publish(e);
}
fn valid_item(e: &Env, x: &Instalment, expiry: u64, previous: u64) {
    if x.amount <= 0
        || x.due <= e.ledger().timestamp()
        || x.due > expiry
        || x.due < previous
        || x.label.is_empty()
        || x.label.len() > 64
        || x.funded != 0
        || x.clinic_ok
        || x.organiser_ok
        || x.released
    {
        fail(e, Error::Invalid)
    }
}
#[contract]
pub struct CareSplit;
#[contractimpl]
impl CareSplit {
    /// Asset is configured once at deployment. No administrator or withdrawal path.
    pub fn __constructor(e: Env, token: Address) {
        e.storage().instance().set(&Key::Token, &token);
    }
    pub fn token(e: Env) -> Address {
        e.storage().instance().get(&Key::Token).unwrap()
    }
    pub fn create(
        e: Env,
        organiser: Address,
        clinic: Address,
        total: i128,
        schedule: Vec<Instalment>,
        invoice_hash: BytesN<32>,
        expiry: u64,
    ) -> u64 {
        organiser.require_auth();
        if organiser == clinic
            || total <= 0
            || schedule.is_empty()
            || schedule.len() > 24
            || expiry <= e.ledger().timestamp()
            || expiry - e.ledger().timestamp() > 15_552_000
        {
            fail(&e, Error::Invalid)
        }
        let mut sum = 0;
        let mut previous = 0;
        for x in schedule.iter() {
            valid_item(&e, &x, expiry, previous);
            previous = x.due;
            sum = add(&e, sum, x.amount);
        }
        if sum != total {
            fail(&e, Error::Invalid)
        }
        let id: u64 = e.storage().instance().get(&Key::Next).unwrap_or(0);
        e.storage().instance().set(
            &Key::Next,
            &id.checked_add(1)
                .unwrap_or_else(|| fail(&e, Error::Overflow)),
        );
        save(
            &e,
            id,
            &Plan {
                organiser,
                clinic,
                total,
                schedule,
                invoice_hash,
                expiry,
                state: State::PendingClinic,
                current: 0,
                refunded: 0,
                paused: false,
                responded: false,
                topup: Vec::new(&e),
                topup_used: false,
            },
        );
        event(&e, id, "created", 0);
        id
    }
    pub fn accept(e: Env, id: u64, clinic: Address, accepted: bool) {
        let mut p = load(&e, id);
        actor(&e, &clinic, &p.clinic);
        if p.state != State::PendingClinic {
            fail(&e, Error::WrongState)
        }
        if e.ledger().timestamp() >= p.expiry {
            fail(&e, Error::Deadline)
        }
        p.state = if accepted {
            State::Active
        } else {
            State::Cancelled
        };
        save(&e, id, &p);
        event(&e, id, if accepted { "accepted" } else { "rejected" }, 0);
    }
    pub fn contribute(e: Env, id: u64, index: u32, contributor: Address, amount: i128) {
        contributor.require_auth();
        let mut p = load(&e, id);
        active(&e, &p);
        if index != p.current {
            fail(&e, Error::NotCurrent)
        }
        if amount <= 0 {
            fail(&e, Error::Invalid)
        }
        let mut x = p.schedule.get(index).unwrap();
        if amount > x.amount - x.funded {
            fail(&e, Error::Overpay)
        }
        let key = Key::Paid(id, index, contributor.clone());
        let paid: i128 = e.storage().persistent().get(&key).unwrap_or(0);
        e.storage().persistent().set(&key, &add(&e, paid, amount));
        keep(&e, &key);
        x.funded = add(&e, x.funded, amount);
        p.schedule.set(index, x.clone());
        save(&e, id, &p);
        token::Client::new(&e, &Self::token(e.clone())).transfer(
            &contributor,
            &e.current_contract_address(),
            &amount,
        );
        PaidEvent {
            id,
            index,
            contributor,
            amount,
        }
        .publish(&e);
        if x.funded == x.amount {
            event(&e, id, "funded", index);
        }
    }
    pub fn confirm(e: Env, id: u64, index: u32, clinic: Address) {
        let mut p = load(&e, id);
        active(&e, &p);
        if index != p.current {
            fail(&e, Error::NotCurrent)
        }
        actor(&e, &clinic, &p.clinic);
        if p.paused {
            fail(&e, Error::Paused)
        }
        let mut x = p.schedule.get(p.current).unwrap();
        x.clinic_ok = true;
        p.schedule.set(p.current, x);
        save(&e, id, &p);
        event(&e, id, "clinic_confirmed", p.current);
    }
    pub fn approve(e: Env, id: u64, index: u32, organiser: Address) {
        let mut p = load(&e, id);
        active(&e, &p);
        if index != p.current {
            fail(&e, Error::NotCurrent)
        }
        actor(&e, &organiser, &p.organiser);
        if p.paused {
            fail(&e, Error::Paused)
        }
        let mut x = p.schedule.get(p.current).unwrap();
        x.organiser_ok = true;
        p.schedule.set(p.current, x);
        save(&e, id, &p);
        event(&e, id, "organiser_approved", p.current);
    }
    /// Anyone may execute the already authorised payout; destination is immutable.
    pub fn release(e: Env, id: u64, index: u32) {
        let mut p = load(&e, id);
        active(&e, &p);
        if index != p.current {
            fail(&e, Error::NotCurrent)
        }
        if p.paused {
            fail(&e, Error::Paused)
        }
        let mut x = p.schedule.get(index).unwrap();
        if x.released {
            fail(&e, Error::WrongState)
        }
        if x.funded != x.amount {
            fail(&e, Error::Unfunded)
        }
        if !x.clinic_ok || !x.organiser_ok {
            fail(&e, Error::MissingApproval)
        }
        x.released = true;
        p.schedule.set(index, x.clone());
        p.current = p
            .current
            .checked_add(1)
            .unwrap_or_else(|| fail(&e, Error::Overflow));
        if p.current == p.schedule.len() {
            p.state = State::Completed;
            p.topup = Vec::new(&e);
        }
        save(&e, id, &p);
        token::Client::new(&e, &Self::token(e.clone())).transfer(
            &e.current_contract_address(),
            &p.clinic,
            &x.amount,
        );
        event(&e, id, "released", index);
        if p.state == State::Completed {
            event(&e, id, "completed", index);
        }
    }
    pub fn cancel(e: Env, id: u64, organiser: Address) {
        let mut p = load(&e, id);
        actor(&e, &organiser, &p.organiser);
        if p.state != State::Active && p.state != State::PendingClinic {
            fail(&e, Error::WrongState)
        }
        if e.ledger().timestamp() >= p.expiry {
            fail(&e, Error::Deadline)
        }
        p.state = State::Cancelled;
        p.topup = Vec::new(&e);
        save(&e, id, &p);
        event(&e, id, "cancelled", p.current);
    }
    pub fn expire(e: Env, id: u64) {
        let mut p = load(&e, id);
        if p.state != State::Active && p.state != State::PendingClinic {
            fail(&e, Error::WrongState)
        }
        if e.ledger().timestamp() < p.expiry {
            fail(&e, Error::TooEarly)
        }
        p.state = State::Expired;
        p.topup = Vec::new(&e);
        save(&e, id, &p);
        event(&e, id, "expired", p.current);
    }
    pub fn contribution(e: Env, id: u64, index: u32, contributor: Address) -> i128 {
        let key = Key::Paid(id, index, contributor);
        if e.storage().persistent().has(&key) {
            keep(&e, &key);
        }
        e.storage().persistent().get(&key).unwrap_or(0)
    }
    pub fn refundable(e: Env, id: u64, contributor: Address) -> i128 {
        let p = load(&e, id);
        if p.state != State::Cancelled
            && p.state != State::Expired
            && !((p.state == State::Active || p.state == State::PendingClinic)
                && e.ledger().timestamp() >= p.expiry)
        {
            return 0;
        }
        let key = Key::Claimed(id, contributor.clone());
        if e.storage().persistent().has(&key) {
            keep(&e, &key);
            return 0;
        }
        let mut sum = 0;
        for i in 0..p.schedule.len() {
            if !p.schedule.get(i).unwrap().released {
                sum = add(
                    &e,
                    sum,
                    Self::contribution(e.clone(), id, i, contributor.clone()),
                );
            }
        }
        sum
    }
    pub fn refund(e: Env, id: u64, contributor: Address) -> i128 {
        contributor.require_auth();
        let p = load(&e, id);
        if (p.state == State::Active || p.state == State::PendingClinic)
            && e.ledger().timestamp() >= p.expiry
        {
            Self::expire(e.clone(), id);
        }
        let amount = Self::refundable(e.clone(), id, contributor.clone());
        if amount == 0 {
            fail(&e, Error::NothingToRefund)
        }
        let mut updated = load(&e, id);
        updated.refunded = add(&e, updated.refunded, amount);
        save(&e, id, &updated);
        // Consume the accounting records as well as a claim marker. A claim marker
        // expiring or being archived must never resurrect a refunded balance.
        for i in 0..p.schedule.len() {
            if !p.schedule.get(i).unwrap().released {
                e.storage()
                    .persistent()
                    .remove(&Key::Paid(id, i, contributor.clone()));
            }
        }
        let key = Key::Claimed(id, contributor.clone());
        e.storage().persistent().set(&key, &true);
        keep(&e, &key);
        token::Client::new(&e, &Self::token(e.clone())).transfer(
            &e.current_contract_address(),
            &contributor,
            &amount,
        );
        RefundEvent {
            id,
            contributor,
            amount,
        }
        .publish(&e);
        amount
    }
    pub fn propose_topup(e: Env, id: u64, clinic: Address, item: Instalment) {
        let mut p = load(&e, id);
        active(&e, &p);
        actor(&e, &clinic, &p.clinic);
        if p.topup_used {
            fail(&e, Error::TopupUsed)
        }
        valid_item(&e, &item, p.expiry, p.schedule.last().unwrap().due);
        add(&e, p.total, item.amount);
        p.topup_used = true;
        p.topup = soroban_sdk::vec![&e, item];
        save(&e, id, &p);
        event(&e, id, "topup_proposed", p.schedule.len());
    }
    pub fn decide_topup(e: Env, id: u64, organiser: Address, approved: bool) {
        let mut p = load(&e, id);
        active(&e, &p);
        actor(&e, &organiser, &p.organiser);
        let x = p
            .topup
            .pop_back()
            .unwrap_or_else(|| fail(&e, Error::WrongState));
        if approved {
            if x.due <= e.ledger().timestamp() {
                fail(&e, Error::Deadline)
            }
            p.total = add(&e, p.total, x.amount);
            p.schedule.push_back(x);
        }
        save(&e, id, &p);
        event(
            &e,
            id,
            if approved {
                "topup_approved"
            } else {
                "topup_rejected"
            },
            p.schedule.len() - 1,
        );
    }
    pub fn pause(e: Env, id: u64, organiser: Address) {
        let mut p = load(&e, id);
        active(&e, &p);
        actor(&e, &organiser, &p.organiser);
        if p.paused {
            fail(&e, Error::WrongState)
        }
        p.paused = true;
        p.responded = false;
        let mut x = p.schedule.get(p.current).unwrap();
        x.clinic_ok = false;
        x.organiser_ok = false;
        p.schedule.set(p.current, x);
        save(&e, id, &p);
        event(&e, id, "paused", p.current);
    }
    pub fn respond(e: Env, id: u64, clinic: Address) {
        let mut p = load(&e, id);
        active(&e, &p);
        actor(&e, &clinic, &p.clinic);
        if !p.paused {
            fail(&e, Error::WrongState)
        }
        p.responded = true;
        save(&e, id, &p);
        event(&e, id, "clinic_responded", p.current);
    }
    pub fn resume(e: Env, id: u64, organiser: Address) {
        let mut p = load(&e, id);
        active(&e, &p);
        actor(&e, &organiser, &p.organiser);
        if !p.paused || !p.responded {
            fail(&e, Error::NoResponse)
        }
        p.paused = false;
        save(&e, id, &p);
        event(&e, id, "resumed", p.current);
    }
    pub fn plan(e: Env, id: u64) -> Plan {
        load(&e, id)
    }
    pub fn stage(e: Env, id: u64, index: u32) -> Stage {
        let p = load(&e, id);
        let x = p
            .schedule
            .get(index)
            .unwrap_or_else(|| fail(&e, Error::Invalid));
        if x.released {
            Stage::Released
        } else if p.state == State::Cancelled
            || p.state == State::Expired
            || e.ledger().timestamp() >= p.expiry
        {
            Stage::Refundable
        } else if index != p.current || p.state == State::PendingClinic {
            Stage::Upcoming
        } else if x.funded == x.amount {
            Stage::Funded
        } else {
            Stage::Funding
        }
    }
}

#[cfg(test)]
mod test;
