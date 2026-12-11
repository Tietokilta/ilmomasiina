# Hacking Ilmomasiina

This document presents a few ways you might want to use Ilmomasiina outside our pre-packaged image.

## Embedding with state hooks and providers

To embed events on your own React frontend, you can import the `@tietokilta/ilmomasiina-client` package (available on npm).
This package contains:

- React hooks to fetch and manage state for the Events, SingleEvent and EditSignup routes.
- Provider components that do the fetch and provide the state in a context.
- Locale strings in Finnish and English for all UI needed for those routes.
- Utility functions for formatting API objects, such as flattening and sorting signups.

## API models

You can also implement a fully custom API client by only importing the API models from `@tietokilta/ilmomasiina-models`
(also available on npm).

## App customization

> [!IMPORTANT]
> **If you only wish to change colors, images and texts, do not fork our repo!** Starting with Ilmomasiina 3.0,
> these are all customizable on the Settings page of the admin UI. See the changelog for migration
> instructions.
>
> We expect to release a stable version of Ilmomasiina 3.x in January 2027.

Ilmomasiina is open source, and you can of course customize anything you want by forking the repository
and building your own version.

If you fork the repository and don't modify `ilmomasiina-models`,
your modified backend or frontend should be compatible with the current unmodified versions.

> [!NOTE]
> If you fix bugs or add functionality, it would be *very* appreciated to
> create a pull request to the Tietokilta repository so we can potentially integrate them
> in our version. That also reduces your maintenance work when upgrading.

### Hosting in a subfolder

If you want to host Ilmomasiina in a subfolder like `https://your.domain/ilmo`, instead of directly at
`https://ilmo.your.domain/`, you still need to rebuild the container yourself.

Simply set the `PATH_PREFIX` Docker build argument (or env variable, at build time).
How build arguments are passed depends on your build method; see below.

## Building Docker images

If you modify Ilmomasiina or need `PATH_PREFIX`, you'll need to build your own Docker images.

If you then wish to run Ilmomasiina in the cloud or on a different machine from the one you built it on,
you'll need to push your image to a registry, such as GitHub Container Registry, Docker Hub or Azure
Container Registry, and modify the installation steps to use that source.

### GitHub Actions

The easiest way to build and host your Docker image is using GitHub Actions. Your public repos
have free Actions time. The repository contains a workflow called
[`docker-build.yml`](../.github/workflows//docker-build.yml) that can easily be customized with
variables to build and push an image for your organization.

Simply [enable GitHub Actions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#managing-github-actions-permissions-for-your-repository)
for your fork and modify `docker-build.yml` as instructed in comments:

- Update `env` block with your organization and image name.
- Change the repository names in `jobs.docker.if` to ensure the workflow runs;
  it's automatically disabled on forks to avoid unnecessary errors.
- Change other conditions in `on` and `jobs.docker.if` if you want to build on pushes to a branch
  or a different tag pattern. The `docker` is otherwise set up for either approach.

Your images will be pushed to the tag specified in `env.docker_tag`. With further customization,
you can also use e.g. Docker Hub or Azure Container Registry.

### Local Docker build

You can of course also build images locally.

Variables in `.env.example` can be passed as build args, though don't include secrets there.
Anything that *requires frontend rebuild* needs to be passed as a build arg and won't work as a normal env variable.

```
docker build \
  --build-arg PATH_PREFIX='/ilmo' \
  -t ilmomasiina .
```

You can then use `docker push` to a host of your choice, or run the container locally.

### Docker Compose

If you use Docker Compose, the provided `docker-compose.prod.yml` will build your image automatically.
You can set build args in the `args` block there.
