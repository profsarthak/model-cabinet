# The questions the page asks R. Needs r/*.R and rules.R. Keeps the latest run, so
# clicking a person or asking for measures does not run the model again.

latest <- NULL
uploaded <- NULL

# A visitor's own ties, passed in as two lists of person numbers. Never leaves the browser.
page_upload <- function() {
  uploaded <<- net_from_ties(upload_from, upload_to)
  uploaded$names <<- NULL
  list(n = uploaded$n, ties = length(uploaded$i), dropped = uploaded$dropped)
}

run_for_page <- function(params, seed, actions) {
  if (identical(params$network, "upload")) {
    if (is.null(uploaded)) blocked(c(network = "Choose a file with a list of ties first."))
    params$network <- NULL
    return(simulate(params, seed, actions, network = uploaded))
  }
  simulate(params, seed, actions)
}

# Many runs at once, each with its own seed: only how far each went and how long it took.
page_batch <- function(params, seeds, actions = list()) {
  tryCatch({
    r <- vapply(unlist(seeds), function(s) { x <- run_for_page(params, s, actions); c(x$share, length(x$size) - 1, x$size[length(x$size)]) }, numeric(3))
    list(share = r[1, ], steps = r[2, ], adopters = r[3, ])
  }, blocked = function(e) list(blocked = as.list(e$reasons)))
}

page_run <- function(params, seed, actions, most = 300L) {
  r <- tryCatch(run_for_page(params, seed, actions), blocked = function(e) e)
  if (inherits(r, "blocked")) return(list(blocked = as.list(r$reasons)))
  latest <<- r
  net <- r$nets[[1]]$net
  set.seed(seed)
  drawn <- near(net, c(r$first[1], which.max(net$degree)), most)
  window <- if (identical(params$network, "random") || is.null(params$network)) cascade_window(r$params$phi, r$params$sigma) else numeric(0)
  list(n = r$n, size = r$size, people = r$people, share = r$share, first = r$first,
       on_at = r$on_at, how = r$how, gone_at = r$gone_at, ties = net$degree, threshold = r$threshold,
       drawn = drawn, shapes = lapply(r$nets, function(x) c(list(step = x$step), ties_between(x$net, drawn))),
       window = window, average = mean(net$degree), stopped = r$stopped_early)
}

# The network as it stood at a given step.
network_at <- function(step) {
  steps <- vapply(latest$nets, function(x) as.numeric(x$step), 0)
  latest$nets[[max(which(steps <= step))]]
}

page_person <- function(v, step, most = 60L) {
  r <- latest
  now <- network_at(step)
  nb <- if (now$net$mixed) integer(0) else sort(neighbours(now$net, v))
  list(id = v, ties = now$net$degree[v], threshold = r$threshold[v], need = now$need[v], on_at = r$on_at[v], how = r$how[v],
       saw = r$saw[v], gone_at = r$gone_at[v], neighbours = utils::head(nb, most), neighbours_on = r$on_at[utils::head(nb, most)],
       neighbours_gone = r$gone_at[utils::head(nb, most)], more = max(0, length(nb) - most), mixed = now$net$mixed)
}

page_measures <- function(step) {
  d <- describe_network(network_at(step)$net)
  d$degree <- NULL
  d
}

page_communities <- function(step) {
  net <- network_at(step)$net
  set.seed(1)
  g <- communities(net)
  list(group = g$group, modularity = g$modularity, groups = max(g$group), largest = mean(g$group == 1))
}
