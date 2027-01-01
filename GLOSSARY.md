# UMoney

Personal finance tracking: a user records the money moving in and out of their wallets and sees where it went. The UI is in Italian, so each term lists the word shown to users.

## Language

**Wallet** (UI: _conto_):
A place where a user keeps money, such as a bank account, cash or an investment.
_Avoid_: Account (that is a login account)

**Balance** (UI: _saldo_):
The money in a **Wallet** at a given moment: what it started with plus the effect of its transactions.
_Avoid_: Current value, amount

**Transaction** (UI: _transazione_):
Money moving on a given date, always a positive amount. It is an income (_entrata_) or an expense (_uscita_), each with a category of the same direction, or a transfer (_trasferimento_) between two different **Wallets**, which has no category.
_Avoid_: Movement, entry

**Ledger**:
The record of a user's **Transactions**, and the only thing that changes a **Balance**.
_Avoid_: Transaction handlers, balance updater

**Cash flow** (UI: _flusso di cassa_):
Income minus expenses over a span of days, whatever the **Wallets**. Transfers are not part of it, and a **Transaction** counts from the day it is dated.
_Avoid_: Balance (that is the money in a **Wallet**)

**Saving rate** (UI: _tasso di risparmio_):
The part of the income that was not spent. The user can leave a category out of it, which changes nothing else.

**Budget** (UI: _budget_):
The most a user wants to spend on a category in each week, from Monday to Sunday, or in each calendar month.
_Avoid_: Limit, plan
