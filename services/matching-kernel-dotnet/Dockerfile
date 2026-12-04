FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY KestrelMatching.sln ./
COPY Kestrel.Api/Kestrel.Api.csproj Kestrel.Api/
COPY Kestrel.Tests/Kestrel.Tests.csproj Kestrel.Tests/
RUN dotnet restore KestrelMatching.sln

COPY Kestrel.Api/ Kestrel.Api/
RUN dotnet publish Kestrel.Api/Kestrel.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:8080
ENV DOTNET_EnableDiagnostics=0

COPY --from=build /app/publish ./
USER $APP_UID
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -fsS http://localhost:8080/health || exit 1

ENTRYPOINT ["dotnet", "Kestrel.Api.dll"]
