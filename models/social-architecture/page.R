# The questions the page asks R. Needs rules.R. Keeps the latest run, so clicking an actor
# does not run the model again.

latest <- NULL

# A run takes seconds in a browser, so the page gets it a stretch at a time and starts to
# play at once. The result is the same as one long run; see tests/test-rules.R.
stretch <- function(n) max(1, min(12, round(12000 / n)))

# Every actor's money and employer at the end of each new month, one month after another.
page_part <- function(from) {
  t <- (from + 1):(latest$done + 1)
  c(list(n = latest$params$n, months = latest$months, done = latest$done, money = as.integer(latest$money[, t]), employer = as.integer(latest$employer[, t])), as.list(latest$series[t, ]))
}

page_run <- function(params, seed, actions) {
  r <- tryCatch(begin(params, seed, actions), blocked = function(e) e)
  if (inherits(r, "blocked")) return(list(blocked = as.list(r$reasons)))
  latest <<- carry_on(r, min(r$months, stretch(r$params$n)))
  page_part(0)
}
page_more <- function() {
  from <- latest$done
  latest <<- carry_on(latest, min(latest$months, from + stretch(latest$params$n)))
  page_part(from + 1)
}

# Averages over the second half of a run, when it has settled.
settled <- function(r) {
  half <- r$series[(r$months %/% 2 + 2):(r$months + 1), ]
  n <- r$params$n
  c(workers = mean(half$workers) / n, capitalists = mean(half$capitalists) / n, unemployed = mean(half$unemployed) / n,
    wage_share = if (sum(half$revenue) > 0) sum(half$wages) / sum(half$revenue) else 0, gini = gini(r$last$money), largest = max(r$last$workers) / n)
}

# Many runs at once, each with its own seed.
page_batch <- function(params, seeds, actions = list()) {
  tryCatch(as.list(as.data.frame(t(vapply(unlist(seeds), function(s) settled(simulate(params, s, actions)), numeric(6))))),
    blocked = function(e) list(blocked = as.list(e$reasons)))
}

# One actor's story so far.
page_person <- function(v, step) {
  upto <- seq_len(step + 1)
  e <- latest$employer
  owns <- vapply(upto, function(t) sum(e[, t] == v), 0)
  job <- e[v, upto]
  class <- ifelse(job > 0, 2L, ifelse(owns > 0, 3L, 1L))      # 1 unemployed, 2 worker, 3 capitalist
  since <- if (all(class == class[step + 1])) 0 else max(which(class != class[step + 1]))
  list(id = v, money = latest$money[v, step + 1], class = class[step + 1], since = since, employer = job[step + 1], workers = owns[step + 1],
       best = max(latest$money[v, upto]), spells = as.numeric(sum(diff(class) != 0)), months = as.numeric(tabulate(class[-1], 3)))
}

# Kept for the shared page; this model has no measures that take time.
page_measures <- function(step) list(ready = 1)
