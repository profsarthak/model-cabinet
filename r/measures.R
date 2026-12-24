# Measures of a network, shared by every model. Plain base R. Needs r/networks.R.

# Which connected piece each person belongs to: 1 is the largest.
pieces <- function(net) {
  if (net$mixed) return(rep(1L, net$n))
  label <- seq_len(net$n)
  repeat {
    a <- label[net$i]
    b <- label[net$j]
    apart <- a != b
    if (!any(apart)) break
    label[pmax(a, b)[apart]] <- pmin(a, b)[apart]
    repeat {
      up <- label[label]
      if (identical(up, label)) break
      label <- up
    }
  }
  match(label, as.integer(names(sort(table(label), decreasing = TRUE))))
}

# Closed triangles at each person. For every tie, list the ties of whichever end has
# fewer, and see which of those people are also tied to the other end.
triangles <- function(net) {
  small <- net$degree[net$i] <= net$degree[net$j]
  a <- ifelse(small, net$i, net$j)
  b <- ifelse(small, net$j, net$i)
  third <- neighbours(net, a)
  other <- rep.int(b, net$degree[a])
  n <- net$n
  known <- (rep.int(seq_len(n), net$degree) - 1) * n + net$to
  closed <- ((other - 1) * n + third) %in% known
  tabulate(third[closed], n)
}

# Clustering, both common versions:
# average = the typical person's share of neighbour pairs who know each other (Watts &
#           Strogatz), over people with at least two ties; overall = the same share
#           across all pairs in the network.
clustering <- function(net) {
  if (net$mixed) return(c(average = 1, overall = 1))
  pairs <- net$degree * (net$degree - 1) / 2
  if (!any(pairs > 0)) return(c(average = NA_real_, overall = NA_real_))
  t <- triangles(net)
  c(average = mean((t / pairs)[pairs > 0]), overall = sum(t) / sum(pairs))
}

# Steps from one person to everyone else. NA = cannot be reached.
steps_from <- function(net, v) {
  d <- rep(NA_integer_, net$n)
  d[v] <- 0L
  edge <- v
  far <- 0L
  while (length(edge)) {
    far <- far + 1L
    nb <- unique(neighbours(net, edge))
    edge <- nb[is.na(d[nb])]
    d[edge] <- far
  }
  d
}

# Average number of steps between two people in the largest piece, from up to `from`
# starting people chosen at random. With everyone as a start, it is exact.
path_length <- function(net, from = 40L, piece = pieces(net)) {
  if (net$mixed) return(1)
  inside <- which(piece == 1L)
  if (length(inside) < 2) return(NA_real_)
  start <- inside[sample.int(length(inside), min(from, length(inside)))]
  mean(vapply(start, function(v) sum(steps_from(net, v), na.rm = TRUE), 0)) / (length(inside) - 1)
}

# How much more often ties fall inside groups than chance would give (Newman & Girvan).
modularity <- function(net, group) {
  m <- length(net$i)
  inside <- sum(group[net$i] == group[net$j]) / m
  inside - sum((rowsum(net$degree, group) / (2 * m))^2)
}

# Communities by the Louvain method (Blondel et al. 2008): everyone starts alone, then
# keeps moving to whichever neighbouring group raises modularity most; groups are then
# merged into single points and the same is done again, until nothing improves.
communities <- function(net, passes = 20L) {
  if (net$mixed || !length(net$i)) return(list(group = seq_len(net$n), modularity = 0))
  group <- seq_len(net$n)
  i <- net$i
  j <- net$j
  weight <- rep(1, length(i))
  loops <- numeric(net$n)
  n <- net$n
  total <- 2 * length(i)
  repeat {
    from <- c(i, j)
    o <- order(from)
    to <- c(j, i)[o]
    w <- c(weight, weight)[o]
    many <- tabulate(from, n)
    start <- cumsum(c(0L, many))[seq_len(n)]
    strength <- numeric(n)
    s <- rowsum(c(weight, weight), from)
    strength[as.integer(rownames(s))] <- s
    strength <- strength + 2 * loops
    mine <- seq_len(n)
    size <- strength
    pull <- numeric(n)                                  # weight of ties from v to each group
    moved_any <- FALSE
    check <- many > 0                                   # only people whose surroundings changed
    for (pass in seq_len(passes)) {
      moved <- 0L
      todo <- which(check)
      if (!length(todo)) break
      for (v in todo[sample.int(length(todo))]) {
        check[v] <- FALSE
        at <- start[v] + seq_len(many[v])
        g <- mine[to[at]]
        for (k in seq_along(g)) pull[g[k]] <- pull[g[k]] + w[at[k]]
        here <- mine[v]
        size[here] <- size[here] - strength[v]
        gain <- pull[g] - size[g] * strength[v] / total
        best <- which.max(gain)
        if (gain[best] > pull[here] - size[here] * strength[v] / total + 1e-12) {
          mine[v] <- g[best]
          moved <- moved + 1L
          check[to[at]] <- TRUE
        }
        size[mine[v]] <- size[mine[v]] + strength[v]
        pull[g] <- 0
      }
      if (moved) moved_any <- TRUE
      if (moved <= n / 500) break
    }
    if (!moved_any) break
    mine <- match(mine, unique(mine))
    group <- mine[group]
    a <- mine[i]
    b <- mine[j]
    n <- max(mine)
    merged <- numeric(n)
    old <- rowsum(loops, mine)
    merged[as.integer(rownames(old))] <- old
    same <- a == b
    if (any(same)) {
      add <- rowsum(weight[same], a[same])
      merged[as.integer(rownames(add))] <- merged[as.integer(rownames(add))] + add
    }
    loops <- merged
    pair <- (pmax(a, b) - 1) * n + pmin(a, b)
    if (all(same)) break
    sums <- rowsum(weight[!same], pair[!same])
    key <- as.numeric(rownames(sums))
    i <- (key - 1) %% n + 1
    j <- (key - 1) %/% n + 1
    weight <- as.vector(sums)
  }
  group <- match(group, as.integer(names(sort(table(group), decreasing = TRUE))))
  list(group = group, modularity = modularity(net, group))
}

# The panel beside the network view.
describe_network <- function(net, seed = 1) {
  set.seed(seed)
  piece <- pieces(net)
  list(people = net$n, ties = if (net$mixed) net$n * (net$n - 1) / 2 else length(net$i),
       average_ties = mean(net$degree), most_ties = max(net$degree), alone = sum(net$degree == 0),
       largest_piece = mean(piece == 1L), clustering = clustering(net)[["average"]],
       path_length = path_length(net, piece = piece),
       degree = as.data.frame(table(ties = net$degree), stringsAsFactors = FALSE))
}
