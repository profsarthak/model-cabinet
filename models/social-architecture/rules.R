# The Social Architecture of Capitalism: the model of Wright (2005), Physica A 346, 589-620.
# Plain base R, no packages.
#
# Every actor has money and perhaps an employer. An actor with workers is a capitalist, an
# actor with an employer is a worker, and anyone else is unemployed. One at a time, random
# actors look for work, spend, bring in revenue, fire and pay wages.
#
# simulate() is a pure function: the same settings, seed and actions always give the same
# history. An action never changes the months before it.

published <- function() {
  list(n = 1000, money = 100, wage_low = 10, wage_high = 90, years = 10, spend = 1, by_wealth = TRUE)
}
# n          actors (N)
# money      coins per actor at the start (M/N)
# wage_*     the wage interval, whole coins per month
# years      length of the run; the paper analyses 100 and 15
# spend      largest share of their money someone can spend at once. 1 in Wright (2005);
#            varied by de Borba et al. (2026), who call it Phi_E
# by_wealth  TRUE: richer employers are likelier to be picked (Wright). FALSE is not in the paper

# How the points the paper leaves open are read. The page always uses these; the
# replication also runs the others. See scan.md, section 2.
readings <- function() {
  list(self = "left out",     # or "nobody hired": an actor who picks itself as employer
       round = "down",        # or "nearest": the square brackets in Eq. 2
       coins = "whole",       # or "any": spending and revenue in whole coins
       order = "random")      # or "fixed": the order in which workers are paid
}

# ---- What is allowed -------------------------------------------------------------

most_actors <- 10000
most_turns <- 1.2e6      # actors x months: 100 years with 1,000 actors

is_number <- function(x) is.numeric(x) && length(x) == 1 && is.finite(x)
is_whole <- function(x) is_number(x) && x == round(x)

# Problems with the settings, as named reasons a visitor can read. Empty when fine.
check_params <- function(p) {
  bad <- character(0)
  say <- function(name, ok, reason) if (!isTRUE(ok)) bad[[name]] <<- reason
  say("n", is_whole(p$n) && p$n >= 10 && p$n <= most_actors,
      sprintf("Actors must be a whole number from 10 to %s. More than that is too slow in a browser.", format(most_actors, big.mark = ",")))
  say("years", is_whole(p$years) && p$years >= 1 && p$years <= 500, "The run must last a whole number of years, from 1 to 500.")
  if (!length(bad)) say("years", p$n * p$years * 12 <= most_turns,
      sprintf("That is too long to run in a browser with %s actors. Use fewer years or fewer actors.", format(p$n, big.mark = ",")))
  say("money", is_whole(p$money) && p$money >= 1 && p$money <= 1e5, "Money per actor must be a whole number of coins from 1 to 100,000.")
  say("wage_low", is_whole(p$wage_low) && p$wage_low >= 0, "The lowest wage must be a whole number of coins, 0 or more.")
  say("wage_high", is_whole(p$wage_high) && p$wage_high >= 1 && p$wage_high <= 1e5, "The highest wage must be a whole number of coins from 1 to 100,000.")
  if (is.na(bad["wage_low"]) && is.na(bad["wage_high"])) say("wage_low", p$wage_low <= p$wage_high, "The lowest wage can't be above the highest wage.")
  say("spend", is_number(p$spend) && p$spend > 0 && p$spend <= 1, "The most anyone can spend at once must be above 0 and at most 1. Nobody can spend more than they have.")
  say("by_wealth", is.logical(p$by_wealth) && length(p$by_wealth) == 1 && !is.na(p$by_wealth), "Hiring either favours wealth or it doesn't.")
  bad
}

can_change <- c("wage_low", "wage_high", "spend", "by_wealth")

check_actions <- function(actions, p) {
  for (a in actions) {
    if (!is_whole(a$step) || a$step < 1 || a$step > 6000) return("An action needs a month from 1 to 6,000.")
    if (!isTRUE(a$do %in% c("close_firm", "share_out", "change"))) return("That action does not exist.")
    if (a$do == "change") {
      if (!length(a$to) || !all(names(a$to) %in% can_change)) return("Only wages, spending and the hiring rule can change in the middle of a run.")
      worse <- check_params(utils::modifyList(p, a$to))
      if (length(worse)) return(worse[[1]])
    }
  }
  character(0)
}

blocked <- function(reasons) {
  stop(structure(class = c("blocked", "error", "condition"),
                 list(message = paste(reasons, collapse = " "), call = NULL, reasons = reasons)))
}

# ---- One month ---------------------------------------------------------------------
# n turns. In each, one random actor `a` looks for work if unemployed, someone else spends,
# and then `a` brings in revenue, fires and pays. Five random numbers are drawn for every
# turn, used or not, so that a change in one place does not reshuffle the rest of the run.
# Firing and paying need as many numbers as there are workers, from a stream of their own
# that starts afresh each month.
#
# s: money, employer (0 = none), workers (how many each actor employs), pool (the market
#    value V), and this month's flows.

take_month <- function(s, u, p, how) {
  n <- length(s$money)
  m <- s$money; e <- s$employer; w <- s$workers; pool <- s$pool; income <- s$income
  firm <- ifelse(e > 0, e, ifelse(w > 0, seq_len(n), 0))     # whose firm each actor belongs to, 0 if none
  revenue <- wages <- closed <- hired <- fired <- 0
  low <- p$wage_low; span <- p$wage_high - p$wage_low + 1; average <- (p$wage_low + p$wage_high) / 2
  whole <- how$coins == "whole"; leave_out <- how$self == "left out"; down <- how$round == "down"; shuffle <- how$order == "random"
  spend <- p$spend; by_wealth <- p$by_wealth
  ua <- floor(u[, 1] * n) + 1                       # S1: the active actor
  ub <- floor(u[, 3] * (n - 1)) + 1                 # E1: anyone but the active actor
  ub <- ub + (ub >= ua)
  u2 <- u[, 2]; u4 <- u[, 4]; u5 <- u[, 5]
  for (k in seq_len(n)) {
    a <- ua[k]
    boss <- firm[a]
    if (boss == 0) {                                # H1: hiring
      open <- which(e == 0)
      if (leave_out) open <- open[open != a]
      weight <- cumsum(if (by_wealth) m[open] else rep(1, length(open)))
      total <- if (length(open)) weight[length(open)] else 0
      if (total > 0) {
        c <- open[findInterval(u2[k] * total, weight) + 1]
        if (c != a && m[c] > average) {
          boss <- e[a] <- firm[a] <- firm[c] <- c
          w[c] <- w[c] + 1
          hired <- hired + 1
        }
      }
    }
    b <- ub[k]                                      # E1: expenditure
    has <- m[b]
    x <- if (whole) floor(u4[k] * (floor(spend * has) + 1)) else u4[k] * spend * has
    m[b] <- has - x
    pool <- pool + x
    if (boss == 0) next
    x <- if (whole) floor(u5[k] * (pool + 1)) else u5[k] * pool     # M1: market sample
    pool <- pool - x
    purse <- m[boss] + x
    income[boss] <- income[boss] + x
    revenue <- revenue + x
    if (boss == a) {                                # the active actor is a capitalist
      crew <- which(e == a)
      size <- length(crew)
      r <- stats::runif(3 * size)
      line <- order(r[seq_len(size)])
      can_pay <- if (average > 0) purse / average else Inf
      can_pay <- if (down) floor(can_pay + 1e-9) else round(can_pay)
      out <- max(size - can_pay, 0)                 # F1: firing
      if (out > 0) {
        gone <- crew[line[seq_len(out)]]
        e[gone] <- firm[gone] <- 0
        fired <- fired + out
        w[a] <- size - out
        if (size == out) { closed <- closed + 1; firm[a] <- 0 }
      }
      if (size > out) {                             # W1: wages
        stay <- if (out > 0) line[(out + 1):size] else line
        if (!shuffle) stay <- sort(stay)
        pay <- low + floor(r[size + stay] * span)
        bill <- sum(pay)
        if (bill > purse) {                         # not enough for someone: draw again from what is left
          left <- purse
          for (j in seq_along(pay)) {
            if (pay[j] > left) pay[j] <- if (whole) floor(r[2 * size + stay[j]] * (left + 1)) else r[2 * size + stay[j]] * left
            left <- left - pay[j]
          }
          bill <- sum(pay)
        }
        who <- crew[stay]
        m[who] <- m[who] + pay
        income[who] <- income[who] + pay
        purse <- purse - bill
        wages <- wages + bill
      }
    }
    m[boss] <- purse
  }
  list(money = m, employer = e, workers = w, pool = pool, income = income,
       revenue = revenue, wages = wages, closed = closed, hired = hired, fired = fired)
}

# ---- Actions in the middle of a run -------------------------------------------------
# None of these is in the paper.

act <- function(s, a, p) {
  if (a$do == "close_firm" && any(s$workers > 0)) {
    boss <- which.max(s$workers)
    s$employer[s$employer == boss] <- 0
    s$workers[boss] <- 0
  } else if (a$do == "share_out") {                 # everyone's money pooled and dealt out equally
    each <- sum(s$money) %/% length(s$money)
    extra <- sum(s$money) - each * length(s$money)
    s$money <- rep(each, length(s$money)) + (seq_along(s$money) <= extra)
  }
  s
}

# ---- A whole run ---------------------------------------------------------------------

# Everyone starts with the same money, and nobody has a job.
#
# params:  any of the names in published(); the rest stay as published
# actions: list(list(step = 13, do = "close_firm"),
#               list(step = 25, do = "share_out"),
#               list(step = 37, do = "change", to = list(wage_low = 20, wage_high = 100)))
#          An action at month 13 happens as month 13 begins, so months 0 to 12 never change.
# watch:   a function of (state, month), called at the end of each month, for long studies
simulate <- function(params = list(), seed = 1, actions = list(), how = readings(), keep = TRUE,
                     watch = NULL, month = take_month, limit = TRUE) {
  r <- begin(params, seed, actions, how, keep, limit)
  carry_on(r, r$months, watch, month)
}

flows <- c("workers", "capitalists", "unemployed", "pool", "revenue", "wages", "closed", "hired", "fired")

# A run that has not moved yet.
begin <- function(params = list(), seed = 1, actions = list(), how = readings(), keep = TRUE, limit = TRUE) {
  p <- utils::modifyList(published(), params)
  reasons <- if (limit) check_params(p) else character(0)
  if (!is_whole(seed) || abs(seed) > 2e9) reasons[["seed"]] <- "The seed must be a whole number."
  if (length(reasons)) blocked(reasons)
  reasons <- check_actions(actions, p)
  if (length(reasons)) blocked(c(actions = reasons))

  months <- p$years * 12
  set.seed(seed)                                    # every month has two seeds of its own, fixed at the start
  streams <- sample.int(2000000000L, 2L)
  set.seed(streams[1]); turns <- sample.int(2000000000L, months)
  set.seed(streams[2]); pays <- sample.int(2000000000L, months)

  n <- p$n
  state <- list(money = rep(as.numeric(p$money), n), employer = numeric(n), workers = numeric(n), pool = 0,
                income = numeric(n), revenue = 0, wages = 0, closed = 0, hired = 0, fired = 0)
  r <- list(params = p, seed = seed, actions = actions, months = months, how = how, rules = p, turns = turns, pays = pays,
            done = 0, last = state, series = as.data.frame(matrix(0, months + 1, length(flows), dimnames = list(NULL, flows))))
  r$series$unemployed[1] <- n
  if (keep) {
    r$money <- r$employer <- matrix(0, n, months + 1)
    r$money[, 1] <- state$money
  }
  r
}

# The same run, `upto` months in. Going there in one stretch or in several gives the same history.
carry_on <- function(r, upto, watch = NULL, month = take_month) {
  s <- r$last
  n <- r$params$n
  now <- r$rules
  keep <- !is.null(r$money)
  series <- as.matrix(r$series)
  money <- r$money; employer <- r$employer
  r$money <- r$employer <- NULL                     # let go, so R changes them in place
  when <- vapply(r$actions, function(a) as.numeric(a$step), 0)
  for (t in seq_len(upto)[seq_len(upto) > r$done]) {
    for (k in which(when == t)) {
      a <- r$actions[[k]]
      if (a$do == "change") now <- utils::modifyList(now, a$to)
      s <- act(s, a, now)
    }
    if (t %% 12 == 1) s$income <- numeric(n)        # income is counted by the year
    set.seed(r$turns[t]); u <- matrix(stats::runif(5 * n), n)
    set.seed(r$pays[t])
    s <- month(s, u, now, r$how)
    owners <- sum(s$workers > 0); staff <- sum(s$workers)
    series[t + 1, ] <- c(staff, owners, n - staff - owners, s$pool, s$revenue, s$wages, s$closed, s$hired, s$fired)
    if (keep) { money[, t + 1] <- s$money; employer[, t + 1] <- s$employer }
    if (!is.null(watch)) watch(s, t)
  }
  r$series <- as.data.frame(series); r$last <- s; r$rules <- now; r$done <- max(r$done, upto)
  if (keep) { r$money <- money; r$employer <- employer }
  r
}

# ---- Measures --------------------------------------------------------------------------

# 0 when everyone has the same, near 1 when one person has everything.
gini <- function(x) {
  x <- sort(x); n <- length(x)
  if (sum(x) == 0) return(0)
  2 * sum(seq_len(n) * x) / (n * sum(x)) - (n + 1) / n
}
