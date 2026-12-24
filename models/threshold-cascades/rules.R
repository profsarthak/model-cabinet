# Threshold cascades: the model of Watts (2002), PNAS 99(9), 5766-5771.
# Plain base R. Needs r/networks.R.
#
# The rule: a person turns on if at least a fraction phi of their neighbours is on.
# Everyone starts off, one random person is switched on, people update once per step in
# a random order, and once on they stay on.
#
# simulate() is a pure function: the same settings, seed and actions always give the
# same history. Each source of chance has its own stream, so changing one setting does
# not reshuffle the others, and an action never changes the steps before it.

published <- function() {
  list(n = 10000, z = 4, phi = 0.18, sigma = 0, seeds = 1, network = "random",
       moved = 0.1, reinforcing = TRUE, delay = 0)
}

# ---- What is allowed -------------------------------------------------------------

most_people <- 20000
most_ties <- 500000

is_number <- function(x) is.numeric(x) && length(x) == 1 && is.finite(x)
is_whole <- function(x) is_number(x) && x == round(x)

# Problems with the settings, as named reasons a visitor can read. Empty when fine.
check_params <- function(p, uploaded = FALSE) {
  bad <- character(0)
  say <- function(name, ok, reason) if (!isTRUE(ok)) bad[[name]] <<- reason
  say("n", is_whole(p$n) && p$n >= 10 && p$n <= most_people,
      sprintf("People must be a whole number from 10 to %s. More than that is too slow in a browser.",
              format(most_people, big.mark = ",")))
  kinds <- c("random", "lattice", "small_world", "scale_free", "mixed")
  say("network", p$network %in% kinds, "That network structure does not exist.")
  if (!length(bad) && !uploaded && p$network != "mixed") {
    say("z", is_number(p$z) && p$z > 0, "Average ties must be above 0. With no ties, nobody can persuade anybody.")
    if (is.na(bad["z"])) say("z", p$z <= (p$n - 1) / 2,
      sprintf("With %s people, the average cannot go above %s here. For everyone tied to everyone, choose fully mixed.",
              format(p$n, big.mark = ","), format(floor((p$n - 1) / 2), big.mark = ",")))
    if (is.na(bad["z"])) say("z", p$n * p$z / 2 <= most_ties,
      sprintf("That would be more than %s ties, which is too slow in a browser. Use fewer people or fewer ties.",
              format(most_ties, big.mark = ",", scientific = FALSE)))
  }
  say("phi", is_number(p$phi) && p$phi > 0 && p$phi <= 1,
      "The threshold is a share of neighbours, so it must be above 0 and at most 1. At 0, people would turn on with nobody to follow.")
  say("sigma", is_number(p$sigma) && p$sigma >= 0 && p$sigma <= 0.5,
      "The spread of thresholds must be between 0 and 0.5.")
  say("seeds", is_whole(p$seeds) && p$seeds >= 1 && (uploaded || !is_number(p$n) || p$seeds <= p$n),
      "Start with at least one person on, and no more than there are people.")
  say("moved", is_number(p$moved) && p$moved >= 0 && p$moved <= 1,
      "The share of ties moved must be between 0 and 1.")
  say("reinforcing", is.logical(p$reinforcing) && length(p$reinforcing) == 1 && !is.na(p$reinforcing),
      "The reinforcing loop is either on or off.")
  say("delay", is_whole(p$delay) && p$delay >= 0 && p$delay <= 50,
      "The delay must be a whole number of steps from 0 to 50.")
  bad
}

can_change <- c("phi", "sigma", "reinforcing", "delay")

check_actions <- function(actions, p, n) {
  for (a in actions) {
    if (!is_whole(a$step) || a$step < 1 || a$step > 5000) return("An action needs a step from 1 to 5,000.")
    if (!isTRUE(a$do %in% c("shock", "remove_hub", "move_ties", "change"))) return("That action does not exist.")
    if (a$do == "shock" && !(is_whole(a$people) && a$people >= 1 && a$people <= n))
      return("A shock must switch on at least one person, and no more than there are people.")
    if (a$do == "move_ties") {
      if (p$network == "mixed") return("Everyone is tied to everyone here, so there are no ties to move.")
      if (!(is_number(a$share) && a$share >= 0 && a$share <= 1)) return("The share of ties moved must be between 0 and 1.")
    }
    if (a$do == "change") {
      if (!length(a$to) || !all(names(a$to) %in% can_change)) return("Only the threshold, its spread, the loop and the delay can change mid-run.")
      worse <- check_params(utils::modifyList(p, a$to), uploaded = TRUE)
      if (length(worse)) return(worse[[1]])
    }
  }
  character(0)
}

blocked <- function(reasons) {
  stop(structure(class = c("blocked", "error", "condition"),
                 list(message = paste(reasons, collapse = " "), call = NULL, reasons = reasons)))
}

# ---- Pieces of the rule ------------------------------------------------------------

# Watts defines thresholds on the unit interval, so the normal curve is cut at 0 and 1.
# `u` is one fixed random number per person: changing phi moves everyone's threshold but
# keeps their place in the order.
thresholds <- function(u, phi, sigma) {
  if (sigma == 0) return(rep(phi, length(u)))
  low <- stats::pnorm(0, phi, sigma)
  high <- stats::pnorm(1, phi, sigma)
  pmin(1, pmax(0, stats::qnorm(low + u * (high - low), phi, sigma)))
}

# How many neighbours must be on. The small tolerance keeps 0.2 * 5 at 1, not 2.
# At least one is always needed, and someone with no ties can never be persuaded.
neighbours_needed <- function(degree, phi) {
  need <- pmax(ceiling(phi * degree - 1e-9), 1)
  need[degree == 0] <- Inf
  need
}

# Use a separate stream of chance for one expression, then carry on where we were.
with_stream <- function(seed, expr) {
  old <- get(".Random.seed", globalenv())
  on.exit(assign(".Random.seed", old, globalenv()))
  set.seed(seed)
  expr
}

# People whose being on can persuade others. With the reinforcing loop off, only those
# switched on from outside count: the first people and anyone hit by a shock.
persuading <- function(s) s$here & !is.na(s$on_at) & (s$reinforcing | s$how != 2L)

# ---- One step ----------------------------------------------------------------------
# Everyone takes one turn, in the random order `turn`. A person sees who is on when
# their turn comes, including people who turned on earlier in the same step.
# how: 1 = on from the start, 2 = persuaded, 3 = shock.

take_step <- function(s, step, turn) {
  if (s$net$mixed) return(take_step_mixed(s, step, turn))
  n <- s$net$n
  if (s$recount) {
    s$seen <- tabulate(neighbours(s$net, which(persuading(s))), n)
    look <- seq_len(n)
    s$recount <- FALSE
  } else {
    fresh <- if (s$reinforcing) s$fresh else integer(0)
    nb <- neighbours(s$net, fresh)
    s$seen <- s$seen + tabulate(nb, n)
    look <- unique(nb)
  }
  seen <- s$seen                                      # plus those who turn on earlier this step
  ready <- function(v) v[is.na(s$on_at[v]) & is.na(s$due[v]) & s$here[v] & seen[v] >= s$need[v]]

  s$fresh <- integer(0)
  wave <- if (s$waiting) which(s$due == step & is.na(s$on_at) & s$here) else integer(0)
  if (s$delay == 0) wave <- c(wave, ready(look))
  touched <- list(look)
  while (length(wave)) {
    s$on_at[wave] <- step
    s$how[wave] <- 2L
    s$fresh <- c(s$fresh, wave)
    if (!s$reinforcing) break
    nb <- neighbours(s$net, wave)
    nb <- nb[rep.int(turn[wave], s$net$degree[wave]) < turn[nb]]
    seen <- seen + tabulate(nb, n)
    nb <- unique(nb)
    touched[[length(touched) + 1L]] <- nb
    wave <- if (s$delay == 0) ready(nb) else integer(0)
  }
  if (s$delay > 0) {
    decided <- ready(unique(unlist(touched)))
    s$due[decided] <- step + s$delay
    s$saw[decided] <- seen[decided]
  } else {
    now <- s$fresh[is.na(s$saw[s$fresh])]
    s$saw[now] <- seen[now]
  }
  s
}

# Fully mixed: everyone sees the whole population, so one running count is enough.
take_step_mixed <- function(s, step, turn) {
  count <- sum(persuading(s))
  s$recount <- FALSE
  s$fresh <- integer(0)
  open <- s$here & is.na(s$on_at)
  for (v in order(turn)) {
    if (!open[v]) next
    if (is.na(s$due[v]) && count >= s$need[v]) {
      s$saw[v] <- count
      s$due[v] <- step + s$delay
    }
    if (!is.na(s$due[v]) && s$due[v] == step) {
      s$on_at[v] <- step
      s$how[v] <- 2L
      s$fresh <- c(s$fresh, v)
      if (s$reinforcing) count <- count + 1
    }
  }
  s
}

# ---- Actions in the middle of a run -------------------------------------------------

# How a network looks after its rules or ties change.
refresh <- function(s) {
  degree <- if (s$net$mixed) ifelse(s$here, sum(s$here) - 1, 0) else s$net$degree
  s$need <- neighbours_needed(degree, s$threshold)
  s$recount <- TRUE
  s
}

best_connected <- function(s) {
  degree <- s$net$degree
  degree[!s$here] <- -1
  which.max(degree)
}

act <- function(s, a, step, seed) {
  if (a$do == "shock") {
    off <- which(s$here & is.na(s$on_at))
    hit <- off[with_stream(seed, sample.int(length(off), min(a$people, length(off))))]
    s$on_at[hit] <- step
    s$how[hit] <- 3L
  } else if (a$do == "remove_hub") {
    v <- best_connected(s)
    s$here[v] <- FALSE
    s$gone_at[v] <- step
    if (!s$net$mixed) {
      keep <- s$net$i != v & s$net$j != v
      s$net <- with_ties(s$net, s$net$i[keep], s$net$j[keep])
    }
  } else if (a$do == "move_ties") {
    e <- with_stream(seed, {
      pick <- which(stats::runif(length(s$net$i)) < a$share)
      move_ties(s$net$n, s$net$i, s$net$j, pick, which(s$here))
    })
    s$net <- with_ties(s$net, e$i, e$j)
  } else if (a$do == "change") {
    s$rules <- utils::modifyList(s$rules, a$to)
    s$threshold <- thresholds(s$u, s$rules$phi, s$rules$sigma)
    s$reinforcing <- s$rules$reinforcing
    s$delay <- s$rules$delay
  }
  refresh(s)
}

# ---- A whole run ---------------------------------------------------------------------

# params:  any of the names in published(); the rest stay as published
# actions: list(list(step = 3, do = "remove_hub"),
#               list(step = 5, do = "shock", people = 10),
#               list(step = 6, do = "move_ties", share = 0.1),
#               list(step = 8, do = "change", to = list(phi = 0.1)))
#          An action at step 5 happens as step 5 begins, so steps 0 to 4 never change.
# network: a network built elsewhere, such as an uploaded one
simulate <- function(params = list(), seed = 1, actions = list(), network = NULL,
                     max_steps = 5000L, stepper = take_step) {
  p <- utils::modifyList(published(), params)
  if (!is.null(network)) p$n <- network$n
  reasons <- check_params(p, uploaded = !is.null(network))
  if (!is_whole(seed) || abs(seed) > 2e9) reasons[["seed"]] <- "The seed must be a whole number."
  if (length(reasons)) blocked(reasons)
  reasons <- check_actions(actions, p, p$n)
  if (length(reasons)) blocked(c(actions = reasons))

  set.seed(seed)
  streams <- sample.int(2000000000L, 5L)
  set.seed(streams[1])
  net <- if (is.null(network)) make_network(p$network, p$n, p$z, p$moved) else network
  n <- net$n
  set.seed(streams[2])
  u <- stats::runif(n)
  set.seed(streams[3])
  first <- sample.int(n, p$seeds)
  set.seed(streams[4])

  s <- list(net = net, u = u, rules = p[can_change], threshold = thresholds(u, p$phi, p$sigma),
            reinforcing = p$reinforcing, delay = p$delay, here = rep(TRUE, n),
            on_at = rep(NA_integer_, n), how = integer(n), due = rep(NA_real_, n),
            saw = rep(NA_real_, n), gone_at = rep(NA_integer_, n), fresh = first, waiting = p$delay > 0)
  s$on_at[first] <- 0L
  s$how[first] <- 1L
  s <- refresh(s)

  when <- vapply(actions, function(a) as.numeric(a$step), 0)
  s$waiting <- s$waiting || any(vapply(actions, function(a) isTRUE(a$to$delay > 0), NA))
  last_action <- max(0, when)
  size <- length(first)
  people <- n
  nets <- list(list(step = 0L, net = net, need = s$need))
  step <- 0L
  last_change <- 0L
  while (step < max_steps) {
    step <- step + 1L
    for (k in which(when == step)) {
      s <- act(s, actions[[k]], step, streams[5] + k)
      nets[[length(nets) + 1L]] <- list(step = step, net = s$net, need = s$need)
    }
    turn <- sample.int(n)     # drawn every step, used or not, so later steps stay in line
    s <- stepper(s, step, turn)
    size[step + 1L] <- sum(!is.na(s$on_at) & s$here)
    people[step + 1L] <- sum(s$here)
    if (length(s$fresh) || step <= last_action) last_change <- step
    else if (!s$waiting || !any(s$due > step & is.na(s$on_at) & s$here, na.rm = TRUE)) break
  }
  keep <- seq_len(last_change + 1L)
  list(params = p, seed = seed, actions = actions, n = n, first = first,
       size = size[keep], people = people[keep], share = size[last_change + 1L] / people[last_change + 1L],
       on_at = s$on_at, how = s$how, saw = s$saw, gone_at = s$gone_at, threshold = s$threshold,
       nets = nets, stopped_early = step >= max_steps && last_change == step)
}

# Only the final share, for large batches. Nobody ever turns off, so the order of
# updating cannot change who ends up on, and this can skip it.
final_share <- function(net, phi, seeds = sample.int(net$n, 1L)) {
  need <- neighbours_needed(net$degree, phi)
  on <- logical(net$n)
  on[seeds] <- TRUE
  seen <- numeric(net$n)
  new <- as.integer(seeds)
  while (length(new)) {
    nb <- neighbours(net, new)
    seen <- seen + tabulate(nb, net$n)
    nb <- unique(nb)
    new <- nb[!on[nb] & seen[nb] >= need[nb]]
    on[new] <- TRUE
  }
  sum(on) / net$n
}

# ---- Theory --------------------------------------------------------------------------

# Watts's cascade condition (his Eq. 5), written as a ratio: above 1, global cascades are
# possible. It adds up k(k - 1) over people who would follow a single neighbour, and
# divides by the average number of ties. It assumes a random network with almost no
# closed triangles, so it does not hold for lattices or small worlds.
cascade_ratio <- function(k, share, phi, sigma = 0) {
  follows <- if (sigma == 0) {
    as.numeric(phi * k <= 1 + 1e-9)
  } else {
    low <- stats::pnorm(0, phi, sigma)
    (stats::pnorm(1 / k, phi, sigma) - low) / (stats::pnorm(1, phi, sigma) - low)
  }
  sum((k * (k - 1) * follows * share)[k > 0]) / sum(k * share)
}

# The average numbers of ties between which cascades are possible in a random network.
# Empty when there are none.
cascade_window <- function(phi, sigma = 0, z_max = 60) {
  k <- 0:300
  f <- function(z) cascade_ratio(k, stats::dpois(k, z), phi, sigma) - 1
  z <- seq(0.5, z_max, by = 0.05)
  y <- vapply(z, f, 0)
  cross <- which(diff(sign(y)) != 0)
  vapply(cross, function(i) stats::uniroot(f, z[c(i, i + 1)], tol = 1e-10)$root, 0)
}
